# Estado vigente de MIConversorPDF

- **Callas:** eliminado del código, scripts y CI. No se requiere licencia y no bloquea el desarrollo.
- **PDF/X:** preflight estructural propio y contraste Kura en CI. No se presenta como certificación independiente ISO 15930.
- **Última verificación confirmada:** commit `85322b5efa83dfc23672cee5d496280936360f32`, ejecución CI `50318773002` completada con éxito: Node 18/20/22/24, veraPDF PDF/A y PDF/X estructural/Kura.
- Las entradas inferiores que mencionan herramientas comerciales son notas históricas de ejecuciones anteriores, no tareas pendientes ni requisitos actuales.

---

## Claves ICC de caché: framing, pruebas y artefactos publicados — 18/12/2026

- La función `buildIccTransformCacheKey` usa SHA-256 con longitudes binarias de 32 bits para delimitar el perfil de origen y el de destino, seguido de sus bytes, rendering intent y BPC.
- Se añadieron cuatro pruebas de regresión en `test/icc-cache-key.test.js`: determinismo, pares con concatenación idéntica pero límites distintos, orden/intent/BPC y rechazo de entradas no Buffer.
- Se sincronizaron los artefactos ESM y CommonJS (`dist/document.js`, `dist/cjs/document.js`) y sus declaraciones TypeScript.
- Validación local no ejecutada: esta sesión no dispone de checkout/runner local. La ejecución de GitHub Actions para el PR requiere autorización (última ejecución observada `action_required` y sin jobs publicados); no se declara PASS.
- Commits de esta tanda: `245da529`, `1b0d4d25`, `4f32af21`, `23288701`, `4a3feb66`, `ad34c669`, `4eeed6b8`, `af1e8931`, `d3722356`.

---

## Claves ICC de caché con separación inequívoca de perfiles — 18/12/2026

- Se centralizó la generación de claves de transformaciones ICC en `buildIccTransformCacheKey`.
- La clave SHA-256 ahora incluye longitudes binarias explícitas para los perfiles de origen y destino, sus bytes, la intención de renderizado y BPC. Esto evita tanto colisiones criptográficas prácticas como ambigüedades por concatenación de pares con límites distintos.
- Se añadieron pruebas para determinismo, separación de límites, orden de perfiles, rendering intent, BPC y validación de entradas.
- Commits: `245da529697d26ebd3ab91b610e26d8a1942ae55`, `1b0d4d2529082736cf8e39ce10338bf3a5de7e9f`.
- CI para estos commits pendiente de autorización/ejecución; no se declaran pruebas aprobadas todavía.

---

## Caché de transformaciones ICC: claves resistentes a colisiones — 18/12/2026

- La caché de transformaciones ICC identificaba los perfiles de origen y destino mediante MD5. Como esos perfiles pueden proceder de archivos externos, una colisión elegida podía hacer que dos pares de perfiles distintos compartieran una transformación y produjeran colores incorrectos.
- La clave interna de la caché usa ahora SHA-256. El MD5 que se conserva para `/CheckSum` de archivos PDF adjuntos responde a un requisito distinto del formato PDF y no se modifica.
- Código: `117d6ef704e065c7e9eaae555d4c3f9f4e45e6db`.
- Matriz Node.js 18/20/22/24, veraPDF y preflight PDF/X para este cambio: pendiente de CI; no se atribuye PASS antes de finalizar.

---

## XMP: sincronización del idioma Dublin Core con el catálogo — 18/12/2026

- El catálogo PDF ya declaraba /Lang con el idioma configurado (o en-US por defecto), pero el paquete XMP omitía dc:language. Eso dejaba incompleta la representación de metadatos lingüísticos y dificultaba mantener coherentes ambas declaraciones.
- XMP ahora incluye dc:language como rdf:Bag, conforme al modelo Dublin Core, usando el mismo snapshot de idioma que /Lang. El valor se escapa y valida mediante el mismo control XML 1.0 que el resto de metadatos.
- La cobertura añade pruebas para PDF/A-1b/2b/3b y PDF/X-1a/3/4, más el fallback en-US y el snapshot del idioma ante mutaciones posteriores.
- Pendiente CI Node 18/20/22/24, veraPDF y preflight PDF/X para este commit.

---

## PDF/X: regresión de identificación XMP por revisión — 18/12/2026

- Se añadió una prueba transversal para PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4 que comprueba que XMP declara el namespace de identificación correspondiente a cada revisión y que su GTS_PDFXVersion coincide con el valor del diccionario Info.
- La prueba también impide mezclar el namespace Adobe PDF/X de las revisiones 2003 con el namespace pdfxid utilizado por PDF/X-4.
- Pendiente ejecutar matriz Node 18/20/22/24, veraPDF y preflight estructural PDF/X con este cambio.

---

## XMP/XML 1.0: rechazo de sustitutos UTF-16 aislados — 18/12/2026

- La auditoría del escapado XMP encontró que el filtro anterior bloqueaba controles XML y U+FFFE/U+FFFF, pero permitía sustitutos UTF-16 aislados (por ejemplo U+D800). Esos valores no son puntos de código XML 1.0 válidos y podían producir paquetes XMP malformados.
- La validación ahora recorre puntos de código Unicode y aplica explícitamente la producción Char de XML 1.0: acepta TAB/LF/CR, rangos BMP válidos y puntos suplementarios; rechaza sustitutos aislados, controles prohibidos y U+FFFE/U+FFFF.
- La regresión prueba el rechazo en los cinco campos textuales XMP y conserva un emoji válido como caso suplementario permitido.
- Pendiente CI Node 18/20/22/24, veraPDF y preflight PDF/X para este commit.

---

## PDF/A y PDF/X: metadatos XMP vinculados a la instantánea del documento — 18/12/2026

- La revisión de la ruta XMP detectó que autor, asunto y palabras clave todavía se leían desde el objeto mutable `options`, aunque el diccionario Info y el catálogo ya utilizaban una instantánea.
- La serialización XMP ahora usa las propiedades capturadas al construir el documento para autor, asunto y palabras clave. Título y creador ya usan su instantánea.
- Se añadió una regresión PDF/A-2b que modifica los seis campos y el idioma después del constructor y verifica los valores efectivos en XMP y en el catálogo.
- Pendiente CI y veraPDF para esta corrección; la tanda anterior sí aprobó veraPDF y los preflights estructurales PDF/X.

---

## Validación temprana de metadatos PDF — 18/12/2026

- Se añadió validación de tipos en el constructor para título, autor, asunto, palabras clave, creador e idioma. Los campos OutputCondition conservan su validación PDF/X específica.
- Los valores no textuales fallan ahora en el límite de la API, antes de construir el documento o alcanzar la serialización; los metadatos descriptivos vacíos siguen permitidos.
- Se incorporó una regresión parametrizada para los ocho campos y un caso de compatibilidad para cadenas vacías.
- Pendiente: CI completo en Node 18/20/22/24 y validadores PDF/A/PDF/X de la rama actual.

---

## PDF: instantánea inmutable de metadatos del documento — 18/12/2026

- La revisión de `toBuffer()` encontró que título, autor, asunto, palabras clave, creador e idioma seguían leyéndose desde el objeto `options` del llamador. A diferencia de la compresión y de los campos OutputCondition ya protegidos, podían cambiarse después del constructor y alterar la salida PDF.
- El documento ahora captura esos seis valores al construirse y utiliza la instantánea al escribir el catálogo y el diccionario Info.
- Se añadió una regresión que muta cada campo tras crear el documento y verifica que el PDF conserva los valores originales.
- La ejecución CI de esta corrección queda pendiente; no se declara aprobada hasta finalizar Node 18/20/22/24 y los preflights configurados.

---

## PDF/X: instantánea de OutputCondition validado — 18/12/2026

- La auditoría detectó que PDF/X validaba `OutputConditionIdentifier` y `OutputCondition` al construir el documento, pero volvía a leer el objeto de opciones mutable durante la serialización. Una mutación posterior podía eludir la validación inicial y cambiar la condición declarada en el OutputIntent.
- El documento ahora captura ambos campos tras validarlos y serializa exclusivamente esa instantánea. Se añadió una regresión que muta los valores externos (incluido un valor runtime no textual) y verifica que el OutputIntent conserva los textos originales.
- Validación de esta tanda pendiente de CI y preflights externos.

---

## PDF: respetar la instantánea de compresión — 18/12/2026

- La auditoría detectó que el constructor ya capturaba `compress`, pero `toBuffer()` seguía leyendo el objeto de opciones original. Mutarlo después de crear el documento podía cambiar la compresión de los streams de página.
- La serialización ahora usa la opción capturada por la instancia. Se añadió una regresión que configura compresión desactivada, muta las opciones externas y comprueba que el stream de contenido permanece sin FlateDecode.
- Validación de esta tanda pendiente de GitHub Actions y preflights externos.

---

## ICC: límites estrictos al leer descripciones ASCII desc — 18/12/2026

- `IccProfile.description()` valida ahora el tamaño mínimo del tag `desc`, sus bytes reservados, el contador ASCII y el terminador NUL obligatorio antes de leer el texto. El contador queda acotado al propio tag y no puede consumir datos del siguiente bloque ICC.
- Se agregaron regresiones positivas y negativas para descripción válida, contador cero/excesivo, terminador ausente y bytes reservados no nulos.
- Validación de esta tanda pendiente de GitHub Actions; no se atribuye PASS hasta completar la matriz y los preflights.

---

## Corrección de validación ICC — 18/12/2026

- La ejecución CI #2403 detectó que el nuevo requisito de continuidad entre bloques ICC era demasiado estricto: perfiles legítimos pueden colocar bloques en offsets independientes, con huecos, siempre que las reglas de límites y alineación se cumplan.
- Se retiró esa restricción no normativa. Se conserva el rechazo de solapamientos parciales y la aceptación de referencias exactamente compartidas; se añade regresión que confirma que offsets separados y alineados son válidos.
- La primera ejecución de la nueva comprobación falló en 17 pruebas; no se considera validada. Se espera una nueva matriz completa tras esta corrección.

---

## ICC: continuidad de bloques de etiquetas — 18/12/2026

- El parser ya rechazaba rangos ICC parcialmente solapados y permitía alias exactos. Se completó la regla de ICC.1:2022 7.3: las etiquetas distintas deben formar una secuencia contigua, con solo el relleno de alineación de 0–3 bytes; se rechazan huecos y bytes sobrantes al final del perfil.
- Se amplió el fixture para cubrir alias exacto permitido, solapamiento parcial rechazado y hueco entre etiquetas rechazado.
- La validación de esta revisión queda pendiente de CI; no se declara aprobada hasta que termine la matriz completa.

---

## PDF: aislamiento del catálogo de fuentes y perfil reportado — 18/12/2026

- La auditoría encontró dos lecturas diferidas de `DocumentOptions`: el catálogo de fuentes podía sustituirse después de crear el documento y el informe de preflight podía mostrar un perfil distinto del que realmente se había construido.
- `PdfDocument` captura la referencia del catálogo en el constructor y el nombre del perfil efectivo; la selección de fuentes y `report()` ya no vuelven a consultar esos campos mutables del objeto de opciones.
- Se añadió una regresión que muta el perfil y sustituye el catálogo después de crear el documento. Comprueba que el informe conserva el perfil real y que el catálogo sustituto no se consulta.
- Código: `58dc29015b47d1f22d8c13d85d79c79ac136994a`; prueba: `c8e06c6c760d8c6b492cd6be0f7b5420b2c616a6`.
- CI pendiente para esta revisión.

---

## PDF/ICC: instantánea de opciones de seguridad y salida — 18/12/2026

- `PdfDocument` conservaba una referencia mutable a `DocumentOptions`. Cambiar `requireIccColorManagement` después de construir el documento podía desactivar en tiempo de uso la exigencia de perfil ICC y permitir una conversión aproximada no solicitada; también podía cambiar la compresión de adjuntos y la sobreimpresión predeterminada.
- El documento ahora captura esas opciones al construirse. La mutación posterior del objeto del llamador no altera la política ICC estricta ni las decisiones de salida ya configuradas.
- Se añadió una regresión que intenta desactivar el modo ICC estricto después de crear el documento y confirma que una imagen gris sin perfil de origen sigue siendo rechazada.
- Código: `e96b17887d3975f9a36b1f1c7665bd7c12867ac6`; prueba: `dc766f30960c0d84c0edf6557243b031b1b8231f`.
- La CI para estos commits está pendiente; no se atribuyen resultados de ejecuciones anteriores a esta regresión.

---

## PDF: getters de márgenes con instantáneas defensivas — 18/12/2026

- Los getters públicos `margins` y `pageMargins` exponían los objetos internos del documento. Un consumidor podía mutar accidentalmente sus márgenes y alterar la geometría de contenido o columnas después de validar el diseño.
- Ambos getters devuelven ahora copias superficiales de sus cuatro valores numéricos; el estado interno permanece encapsulado incluso mientras se usan columnas.
- Se añade una regresión para los márgenes activos y los márgenes base de página con columnas habilitadas.
- Código: `e3926543b2e306347c88785d1b2e40f247dc42cf`; prueba: `77eee6a067b8d5966f24b00f3e30804bfbcf347a`.
- CI y preflights de esta revisión pendientes.

---

## PDF: instantánea de tamaños de página configurados — 18/12/2026

- `DocumentOptions.pageSize` acepta una tupla mutable. El constructor conservaba la referencia del llamador como tamaño predeterminado; modificarla después de crear el documento podía alterar silenciosamente las páginas añadidas mediante `addPage()` o `pageBreak()`.
- El tamaño predeterminado ahora se copia al construir el documento, de forma coherente con la copia que ya realiza `section()`.
- Se añade una regresión que modifica ambas dimensiones de la tupla original y verifica que la página siguiente conserva las dimensiones configuradas inicialmente.
- Código: `56a775c49a23268196dae995ece1d12d1931b042`; prueba: `86911202762e301eb22cef1749e326f2653adb1f`.
- CI y preflights para esta revisión pendientes; no se atribuye PASS antes de completarlos.

---

## ZIP: prioridad del nombre UTF-8 sobre Unicode Path — 18/12/2026

- `ZipReader` ignora el campo extra Info-ZIP Unicode Path (`0x7075`) cuando el bit 11 del encabezado ZIP declara que el nombre ya está codificado en UTF-8. En ese caso, el nombre UTF-8 original es autoritativo y un campo extra contradictorio no puede cambiar la ruta efectiva.
- Se añadió una regresión que construye un archivo con nombre UTF-8 válido, CRC coincidente y un Unicode Path alternativo; comprueba que el lector conserva el nombre UTF-8 tanto para el inventario como para la lectura de la entrada.
- Cambio de producción: `b848d88df3b1a495c7c5f35801bc4c8123f2bca4`; prueba: `80773fe180ea7e55019379c646e882624dea4cdd`.
- Validación de GitHub Actions pendiente para estos commits; no se atribuye PASS antes de ejecutar la matriz y los preflights.

---

## ZIP/XML: validación de encoding declarado — 18/12/2026

- La capa ZIP valida ahora que `encoding` en la declaración XML corresponda a los bytes efectivamente decodificados. Se evitan documentos que declaran UTF-16 almacenados como UTF-8 (y viceversa), además de evitar asumir codificaciones heredadas no implementadas.
- Las declaraciones UTF-16LE y UTF-16BE se contrastan con el orden de bytes detectado; UTF-16 genérico admite ambos órdenes detectados.
- Se añadieron pruebas positivas y negativas; pendiente de CI para esta revisión.

---

## DOCX/OPC: validación de destinos de relaciones — 18/12/2026

- Las relaciones internas del archivo `.rels` se validan ahora contra el inventario real de entradas del ZIP. Un `Target` seguro desde el punto de vista de ruta pero inexistente en el paquete se descarta con advertencia.
- Se evita propagar una referencia colgante a la carga de encabezados/pies o recursos gráficos y se agrega una prueba negativa específica.
- La validación automatizada de esta revisión queda pendiente de GitHub Actions.

---

## DOCX/ZIP: compatibilidad de XML UTF-16 — 18/12/2026

- La lectura de partes de texto ZIP aceptaba solo UTF-8; OOXML también permite XML UTF-16LE y UTF-16BE.
- `ZipReader.text()` detecta BOM y firmas XML UTF-16, decodifica ambos órdenes de bytes y rechaza longitudes impares o secuencias no reversibles. UTF-8 mantiene su validación estricta.
- Se añadieron pruebas de integración `readDocx()` con XML UTF-16LE/BE con y sin BOM, además de un caso truncado negativo.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## ZIP/DOCX: rechazar bytes sobrantes tras el flujo DEFLATE — 18/12/2026

- La auditoría confirmó que `inflateRawSync` aceptaba datos adicionales después del final del flujo DEFLATE y devolvía el contenido válido, aunque el campo ZIP `compressed size` incluía esos bytes.
- El lector ahora solicita el consumo de entrada del motor zlib y exige que coincida exactamente con el tamaño comprimido declarado. Se mantienen las comprobaciones de longitud descomprimida y CRC-32.
- Se añadieron regresiones con y sin descriptor de datos para demostrar que los bytes residuales se rechazan.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## PDF/X: validar OutputCondition al construir el documento — 18/12/2026

- La auditoría detectó que `outputCondition` se serializaba directamente en `toBuffer()` sin validación temprana. Un valor runtime no textual o vacío podía crear un documento parcialmente configurado y fallar solo al serializar el PDF.
- El constructor ahora rechaza `outputCondition` no textual o compuesto solo por espacios cuando se proporciona en PDF/X-1a, PDF/X-3 o PDF/X-4. El campo sigue siendo opcional.
- Se agregaron regresiones positivas y negativas para los tres perfiles y se sincronizaron las distribuciones ESM/CommonJS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## JPEG: rechazar bytes ajenos entre segmentos de cabecera — 17/12/2026

- La auditoría detectó que los lectores JPEG avanzaban byte a byte cuando encontraban datos que no comenzaban con el prefijo de marcador `FF` antes del primer scan. Esto permitía aceptar basura entre segmentos o inmediatamente después de SOI.
- `jpegInfo()` y `validateJpegEnd()` ahora rechazan esos bytes fuera de segmento; los bytes de entropía dentro de los scans siguen siendo válidos y se procesan con las reglas propias del scan.
- Se agregan regresiones para bytes insertados entre segmentos de cabecera y después de SOI, verificando ambos lectores.
- CI pendiente; no se declara validado hasta completar la matriz y los preflights.

---

## JPEG: exigir que EOI cierre el flujo — 17/12/2026

- La auditoría detectó que `validateJpegEnd()` devolvía éxito al encontrar el primer marcador EOI aunque el archivo contuviera bytes adicionales o un segundo EOI después del final lógico.
- El validador ahora exige que EOI sea el último marcador/byte del flujo; los bytes residuales se rechazan antes de incrustar el JPEG como `DCTDecode`.
- Se agregan regresiones para un byte residual y un segundo EOI, manteniendo los casos positivos de stuffing, restart markers, scans progresivos y bytes `FF D9` dentro de APP payloads.
- CI pendiente; no se declara validado hasta completar Node.js 18/20/22/24 y los preflights.

---

## PNG: validar el rango de tRNS en inspección de metadatos — 17/12/2026

- La auditoría detectó que `pngInfo()` ya comprobaba longitudes de `tRNS`, pero no verificaba que las claves transparentes de gris/RGB cupieran en la profundidad declarada por `IHDR`; esa comprobación solo existía al decodificar píxeles.
- La validación de cada muestra de 16 bits se traslada al lector compartido: para profundidades inferiores a 16 bits, el valor debe ser menor o igual al máximo representable. Así se evita que `pngInfo()` acepte metadatos imposibles que `decodePng()` rechaza.
- Se añaden regresiones metadata-only para gris y RGB de 8 bits con claves fuera de rango; se conserva la protección de decodificación y se elimina la comprobación duplicada.
- CI pendiente; no se declara validado hasta completar la matriz.

---

## PNG: alinear la regresión metadata-only con el diagnóstico PLTE — 17/12/2026

- La CI #2306 ejecutó 314 pruebas y encontró una única expectativa obsoleta en `pngInfo`: la prueba de PNG indexado sin paleta seguía esperando el texto anterior del error.
- El parser rechaza correctamente el archivo; se actualiza la aserción para exigir el diagnóstico vigente, que nombra la paleta y `PLTE`.
- La misma discrepancia apareció en Node.js 18, 20, 22 y 24. No se relaja la validación ni se altera el comportamiento de producción.
- La nueva ejecución CI queda pendiente; no se atribuye PASS a esta corrección.

---

## PNG: diagnóstico de paleta indexada ausente — 17/12/2026

- La CI #2305 detectó que la nueva validación común de PNG rechazaba correctamente imágenes indexadas sin PLTE, pero el diagnóstico no contenía la palabra «paleta» que esperaba una regresión existente.
- Se armoniza el mensaje para identificar la ausencia de la paleta y el chunk PLTE; se refuerza la aserción para comprobar ambos términos sin relajar el rechazo.
- La corrección funcional es solo diagnóstica: el parser sigue rechazando el PNG tanto en inspección metadata-only como en decodificación.
- La repetición de la matriz y los preflights queda pendiente; no se atribuye PASS antes de completar CI.

---

## Escritor PDF: validación del diccionario de streams — 17/12/2026

- `PdfWriter.addStream()` ahora rechaza fragmentos de diccionario con caracteres fuera de Latin-1 antes de codificarlos; evita truncamiento silencioso en la serialización PDF.
- Valida también que los datos sean un `Buffer` y que `compress` sea booleano, con errores deterministas antes de crear el objeto.
- Se añade regresión positiva (comprimido y sin comprimir) y negativa para Unicode no representable, tipo de datos incorrecto y opción de compresión inválida.
- Se actualizan las salidas ESM y CommonJS junto con el código fuente. Pendiente de la ejecución de CI para confirmar la tanda.

---

## CI completada — CLUT ICC 4D anisotrópica — 17/12/2026

- Run [#50159849505](https://github.com/CMarcos12/desarrollo2/actions/runs/50159849505), commit `4030d57640213b436e413c2eb8481aa65dee3fe5`: matriz Node.js 18/20/22/24 completada con 312/312 pruebas PASS en cada versión.
- El preflight PDF/X estructural terminó PASS para PDF/X-1a, PDF/X-3 y PDF/X-4; qpdf y Kura 1.4.1 también PASS.
- veraPDF terminó PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La nueva regresión cubre una CLUT 2×3×4×5 con tres canales de salida, interacciones cruzadas CMYK, puntos interiores, límites y clipping.

---

## Regresión CLUT CMYK 4D anisotrópica — 17/12/2026

- Se amplía `test/icc-clut.test.js` con una CLUT de rejilla 2×3×4×5 y tres salidas.
- La prueba verifica términos cruzados C×M×Y×K, C×M, Y×K y C×Y×K en puntos interiores, límites y entradas que requieren clipping.
- Esta cobertura complementa las pruebas previas de rejillas 4D uniformes y anisotrópicas afines; detecta errores de strides, orden de dimensiones o interpolación multilineal que una función afín no revelaría.
- Pendiente de CI sobre el nuevo commit. No se atribuye PASS hasta que finalice la matriz Node.js y los preflights.

---

## Validación final de curvas ICC compartidas A/B/M — 17/12/2026

- Run [#50156427824](https://github.com/CMarcos12/desarrollo2/actions/runs/50156427824), checkout `09e78f8`: Node.js 18/20/22, 311/311 PASS; Node.js 24, build y test job PASS.
- La regresión extendida pasa en ambas direcciones: el conjunto M reutiliza el almacenamiento B, A reutiliza dos registros B individuales exactos y conserva un registro A independiente.
- veraPDF PDF/A-1b/2b/3b PASS. Preflight estructural PDF/X-1a/3/4 y contraste Kura 1.4.1 PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La caché de producción queda validada junto con la prueba de alias A/B/M en el checkout de la ejecución.

---

## CI — caché de curvas ICC compartidas — 17/12/2026

- Run [#50156215049](https://github.com/CMarcos12/desarrollo2/actions/runs/50156215049), HEAD de producción `433129f`: Node.js 18/20/22, 311/311 pruebas PASS; Node.js 24 job de build y pruebas PASS.
- veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Alcance de esta CI: caché de curvas y alias exactos A/B. La prueba extendida para alias entre A/B/M se incorporó después y requiere la ejecución posterior antes de marcarse validada.

---

## ICC mAB/mBA — reutilización de registros de curva compartidos — 17/12/2026

- `readMabba()` ahora conserva una caché local indexada por offset absoluto para las curvas A/B/M. Si varios elementos apuntan al mismo registro ICC, la curva se decodifica y valida una sola vez.
- Esto elimina asignaciones `Float64Array` duplicadas y recorridos de monotonicidad redundantes en perfiles que reutilizan almacenamiento permitido por ICC.
- Nueva cobertura en ambas direcciones: M comparte las curvas B, dos registros A reutilizan exactamente registros B individuales y el último registro A se almacena aparte. La prueba ejecuta las transformaciones completas `mAB` y `mBA`.
- La validación de rangos sigue siendo estricta: el caché solo comparte curvas con el mismo offset; no autoriza solapamientos parciales ni cruces con matriz/CLUT.
- Commits de esta tanda: `fa515e9` (regresión inicial), `c74a47e` (fixture corregido), `433129f` (caché de producción), `3a7c598` (ampliación A/B/M).
- Validación completada en CI #50156427824; resultados de matriz y preflight registrados al inicio de este archivo.

---

## Validación de solapamientos y offsets ICC — 17/12/2026

- Se corrigió la fixture de solapamiento `mAB`: el offset matricial ahora está dentro del tag y su rango real invade el bloque de curvas. Antes el test disparaba primero el error de límites y no comprobaba el solapamiento.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Se añaden ahora regresiones para los cinco offsets de bloque `mAB/mBA`: alineación a cuatro bytes y rechazo del límite final del tag. La CI de este añadido queda pendiente.

---

## Solapamiento entre matriz y CLUT ICC — 17/12/2026

- Se prepara una regresión negativa adicional para `mBA`: el bloque matricial y el bloque CLUT apuntan deliberadamente al mismo rango.
- El parser debe rechazar el solapamiento, además de los casos ya añadidos de matriz/curvas para `mAB` y `mBA`.
- La validación queda pendiente de la CI que ejecutará la revisión completa de pruebas.

---

## Rechazo de solapamientos matriz/curvas en LUT ICC — 17/12/2026

- Se añaden controles negativos para perfiles `mAB` y `mBA` donde el bloque matricial invade el rango de datos de las curvas.
- Las pruebas exigen el rechazo por solapamiento de bloques, evitando que una matriz válida en tamaño pero aliasada con datos de curva sea interpretada silenciosamente.
- La nueva CI de esta tanda debe confirmar estos controles en Node.js 18/20/22/24. No se declara PASS antes de observarla.

---

## Cobertura completa de etapas mBA — 17/12/2026

- Se añade una prueba de extremo a extremo que activa curvas B, matriz, curvas M, CLUT y curvas A en una misma LUT `mBA`.
- El vector sigue las cinco etapas y comprueba el resultado numérico del primer canal; los otros dos canales actúan como controles de identidad.
- Esta regresión complementa el caso específico que distingue el orden curvas B → matriz mediante clipping.
- La nueva CI debe confirmar la prueba en Node.js 18/20/22/24 y los preflights PDF/A y PDF/X. No se declara PASS antes de observarlos.

---

## Secuencia inversa mBA — 17/12/2026

- Se añade una regresión numérica de extremo a extremo para el orden B-curves → matriz → M-curves → CLUT → A-curves en una LUT `mBA`.
- El primer canal usa una curva que reduce 0.8 a 0.4 y una matriz posterior que duplica el valor. La prueba distingue el orden correcto (0.8) de la secuencia invertida con recorte (0.5).
- Esta prueba complementa la cobertura `mAB` de curvas, matriz y recorte ya existente.
- Validación CI del commit de esta tanda pendiente; no se declara PASS antes de observar los jobs.

---

## Orden de procesamiento mft2 B2A — 17/12/2026

- Añadida una regresión específica para la secuencia normativa de `lut16Type`: matriz PCS XYZ, curvas 1D de entrada, CLUT y curvas 1D de salida.
- El caso usa una matriz que lleva un canal fuera de rango y una curva de entrada no identidad. Comprueba el recorte entre matriz y curva y distingue el orden correcto de la secuencia inversa.
- La implementación existente ya ejecutaba matriz antes de curvas; esta tanda blinda ese comportamiento frente a regresiones.
- La prueba y la suite completa quedan pendientes de CI en el nuevo commit. No se declara PASS hasta observar el resultado.

---

## Inversión de TRC con meseta final ICC — 17/12/2026

- `tableCurve()` devuelve 1.0 cuando el PCS objetivo alcanza o supera la última muestra. Esto resuelve la búsqueda de cota superior cuando el tramo final contiene valores repetidos, manteniendo el extremo derecho de las mesetas.
- `test/icc-inverse.test.js` verifica la transición estrecha, una meseta interior y la meseta final de una TRC `curv` de 65.536 muestras.
- Commits: `10f7bedd` (implementación y regresión), `a2d7d9c2` (sincronización de distribuciones), `999249b2` (regeneración CI ESM/CommonJS).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## Precisión de inversión de curvas TRC ICC de alta resolución — 17/12/2026

- `src/icc-profile.ts` invierte las TRC muestreadas con búsqueda binaria sobre la tabla codificada completa (O(log n)); las curvas paramétricas usan bisección directa. Se elimina el límite de precisión de la antigua tabla inversa fija de 4096 puntos y se conserva una ruta eficiente para TRC muestreadas.
- Se mantiene el criterio histórico de seleccionar el extremo derecho de una meseta cuando el valor PCS coincide exactamente con ella.
- `test/icc-inverse.test.js` crea un perfil RGB matricial ICC sintético con TRC `curv` de 65.536 muestras y valida tanto la inversión de la transición como el límite de la meseta.
- Commits de implementación y pruebas: `2f3ca00115053215c1cc4f97a7789bc194f75f11`, `46abcb371a51e968ab33e198b4398467d800a5c9`, `571b96b985b8a4902d1ce4de9fe9ed4859958400`, `f3b5817c8974400780bcb952ac397274a7949e41`, `1a399ebbbf6790432c402f58f1ed321abbc0508f`, `2b0786ca74f815e0395c8611ebfe01e9a3197177`, `4a9c753a1d354a1bb586810153235244db90a130`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## Escritor PDF — prevención de truncamiento Latin-1 — 17/12/2026

- `PdfWriter.set()` rechaza cuerpos de texto que contengan unidades UTF-16 superiores a U+00FF antes de convertirlos a bytes Latin-1.
- Se evita que caracteres Unicode (incluidos euro, emoji y sustitutos aislados) se transformen silenciosamente en bytes diferentes. Se mantiene la vía explícita `pdfText()` para cadenas PDF Unicode y `Buffer` para cuerpos binarios.
- Regresiones añadidas en `test/smoke.test.js`: sintaxis ASCII y Buffer binario admitidos; U+0100, euro, emoji y sustitutos aislados rechazados; `pdfText()` sigue serializando texto Unicode.
- Commit de implementación: `01cba41af52643ff3cdae9f66bc3ae247e606b66`. CI específica del cambio todavía pendiente; no se atribuye PASS a esta tanda.

---

## Endurecimiento PDF/A-3 — cadenas Unicode de archivos asociados — 17/12/2026

- `src/document.ts` valida que `filename` y `description` no contengan sustitutos UTF-16 aislados antes de serializar /F, /UF y /Desc como cadenas PDF.
- Se mantienen admitidos los pares sustitutos válidos y los caracteres suplementarios (por ejemplo, emoji); se añaden regresiones para sustituto alto aislado, bajo aislado y descripción malformada.
- Commits de implementación y pruebas: e9fd6a4a5dc6c64334d2a5bded5c0019b234d250 y 41e6c7baab97477258be2a7191d069fba94ce926 (la guarda de validación se corrigió posteriormente en 06b34a2899ffda3cea2da23e43808d344551db9a).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## Corrección de CI — aserción OutputIntent de prueba mft2 — 17/12/2026

- La ejecución #2102 detectó un error sintáctico en una expresión regular de `test/smoke.test.js` (53 de 54 pruebas del archivo habían sido contabilizadas antes de que Node rechazara el módulo al analizar la expresión). No fue un fallo de conversión ICC.
- Reemplazada la expresión regular por `pdf.includes("/S /GTS_PDFX")`, conservando el mismo control de OutputIntent. Commit: `d1b5b7bac95ec77e66fe04f21d06ba9e836ec61e`.
- La ejecución #2102 sobre `0361712750eaaf55d9ca08e063b8bd62aa49f973` falló en Node 18/24 por este error de sintaxis; las matrices Node 20/22 aún estaban en ejecución al corregirlo. La nueva CI debe confirmar la corrección y la regresión mft2 completa.

---

## Integración PDF/X de CMYK mediante ICC mft2 B2A — 17/12/2026

- Añadida en `test/smoke.test.js` una regresión de extremo a extremo: perfil ICC CMYK PDF/X válido con B2A0 mft2 16-bit y CLUT 3D no separable; convierte un vector RGB y compara cada componente CMYK del stream PDF con `ColorTransform`.
- También verifica la presencia del OutputIntent PDF/X. Commit: `0361712750eaaf55d9ca08e063b8bd62aa49f973`.
- La nueva prueba todavía no está aprobada por CI. La ejecución anterior sobre `7db0332a` falló por sintaxis TypeScript en un archivo `.js`; el HEAD `228ee51c` contiene la corrección JavaScript, pero la ejecución correspondiente quedó cancelada/reemplazada. No se atribuye el fallo a ICC.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## Corrección tras CI: sintaxis de prueba ICC B2A — 17/12/2026

- La primera CI del nuevo test detectó que un archivo JavaScript `.js` contenía una aserción de tipo exclusiva de TypeScript. No fue un fallo de la transformación ICC: el módulo no llegó a ejecutarse.
- Corregido en commit `61b17f4004cdc4368e8409af15256a3c02f82a35`; documentación en `6a1f0a0b90ec7110f9b42c0ae9d4b6dc62af7547`.
- La nueva ejecución de CI debe confirmar la prueba en Node.js 18/20/22/24. No se marca como PASS hasta ver los resultados.

---

## Tanda ICC B2A CMYK — regresión de CLUT 3D a cuatro canales — 17/12/2026

- Commit de prueba: `ed02832c73de248932985802641874126e21ba8a`.
- `test/icc-mft2-b2a.test.js`: fixture ICC sintético de clase output, espacio CMYK y PCS XYZ con LUT `B2A0` tipo `mft2` de 16 bits.
- La regresión llama a `IccProfile.fromXyz()` y verifica los cuatro canales de dispositivo, orden C/M/Y/K, rango finito [0,1] y respuesta de CLUT no separable.
- Documentación del cambio: commit `d044f5f1cc10bb76caa46e7e16ccf2f36d05ca88` (CHANGELOG).
- Distribución ESM/CommonJS y ejecución de CI aún pendientes. No se afirma que la prueba haya pasado.
- Alcance: prueba nueva de la ruta B2A legacy mft2; no demuestra cobertura de todas las codificaciones mAB/mBA, intenciones ICC o perfiles CMYK comerciales.

---

## Tanda CMYK TAC conservador — 17/12/2026

- Commit funcional: `4f77a9197be29ae8ef799ac2939b1bd6c15b6ab7`.
- `src/document.ts`: TAC de raster y vectores/texto ahora se redondea hacia arriba para evitar que el informe oculte una superación fraccionaria del límite.
- `test/smoke.test.js`: regresión de 330,2 % vectorial (debe informar 331 %) y expectativa JPEG actualizada al criterio conservador.
- `README.md` y `CHANGELOG.md`: documentan el significado y alcance de la métrica.
- Validación local no ejecutada en esta sesión: no hay checkout/runner Node disponible en la sesión de herramientas. GitHub Actions aún no muestra una ejecución asociada a este SHA; no se declara PASS.
- Los preflights anteriores corresponden a commits anteriores y no validan este cambio. Pendiente ejecutar suite completa Node 18/20/22/24, veraPDF y preflight Kura/estructural.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## Verificación del HEAD bf19ec88 — 17/12/2026

- HEAD inspeccionado en la rama `work/continue-pdf-library`: `bf19ec88be0e7d1997e500bb53df8b8a44caf724`.
- PR #5 confirmado abierto, en borrador y sin fusionar.
- GitHub Actions [run #50096516858](https://github.com/CMarcos12/desarrollo2/actions/runs/50096516858): SUCCESS sobre el HEAD indicado.
- Matriz Node.js 18/20/22/24: PASS; build y suite completa PASS en las cuatro versiones.
- PDF/A-1b, PDF/A-2b y PDF/A-3b: veraPDF PASS.
- PDF/X-1a, PDF/X-3 y PDF/X-4: preflight estructural PASS; Kura 1.4.1 PASS en fixtures positivos y negativos.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Esta tanda no introduce cambios funcionales; registra el resultado verificado del HEAD actual para evitar confundir CI anterior con la revisión publicada.

---

## CI #2088 — campos PAGE/NUMPAGES dinámicos en el cuerpo DOCX — 17/12/2026

- Commit validado: `beec9b3dc210109ac1b5fdd8e4665160abe87337`.
- `src/docx.ts`: activa la resolución diferida de campos de paginación en el cuerpo del DOCX; campos simples y complejos dejan de emitir el valor almacenado y no generan la advertencia de fallback.
- `src/document.ts` y `src/textlayout.ts`: registran la posición de cada campo por página y dibujan el valor después de conocer el total; el ancho de cuatro dígitos se reserva antes del corte de línea, también en el flujo de diseño perezoso.
- `test/smoke.test.js`: 274/274 pruebas PASS en Node.js 18, 20, 22 y 24; regresión de documento de dos páginas, `PAGE`/`NUMPAGES`, ausencia de marcadores privados y verificación del mapa ToUnicode frente a valores almacenados obsoletos.
- GitHub Actions [#50095846642](https://github.com/CMarcos12/desarrollo2/actions/runs/50095846642): SUCCESS. veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 y Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CI #2081 — límite agregado de archivos asociados PDF/A-3 — 17/12/2026

- Commit validado: `1ec48025e568c78cd84ce764a8bdbaedf7efe568`.
- `src/document.ts`: límite agregado de 64 MiB validado antes de copiar buffers; se conserva el máximo de 1.000 adjuntos.
- `test/smoke.test.js`: 273/273 pruebas PASS en Node.js 18, 20, 22 y 24; TypeScript/build PASS.
- GitHub Actions [#50092728515](https://github.com/CMarcos12/desarrollo2/actions/runs/50092728515): SUCCESS. veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 y Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## PDF/A-3 — límite de memoria para archivos asociados — 17/12/2026

- src/document.ts: se limita el contenido agregado de adjuntos a 64 MiB, además del máximo existente de 1.000 archivos. El tamaño se acumula y valida antes de clonar cualquier Buffer, evitando copias parciales antes del rechazo.
- test/smoke.test.js: regresión con dos referencias a un payload de 40 MiB (80 MiB agregados) que debe rechazarse, más control de que los adjuntos válidos conservan la instantánea defensiva frente a mutaciones posteriores del llamador.
- CI del cambio pendiente; no se declara validación hasta completar la matriz y los validadores externos.

## CI #2078 — PNG cICP de rango limitado con TRC paramétrica — 17/12/2026

- `src/icc.ts`: la expansión de rango limitado se representa mediante curvas ICC paramétricas tipo 4 (incluidas las transferencias BT.709, sRGB, gamma 2.2/2.8 y lineal). Se corrige la continuidad en el umbral después de cuantizar coeficientes 16.16; la validación de curvas monótonas se mantiene estricta.
- `src/png.ts`: se admite `full_range_flag=0` para los modelos SDR/matriz identidad ya soportados; RGB y Gray utilizan curvas de rango limitado. Los perfiles sRGB canónicos solo se reutilizan en rango completo.
- `test/smoke.test.js`: 272 pruebas totales; nuevas comprobaciones de negro, blanco y tonos medios para RGB gamma 2.2, RGB sRGB y Gray.
- GitHub Actions [#50091447642](https://github.com/CMarcos12/desarrollo2/actions/runs/50091447642): SUCCESS. Node.js 18/20/22/24 PASS; 272/272 pruebas por versión; veraPDF PDF/A-1b/2b/3b PASS; qpdf, preflight PDF/X estructural y Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CI #2068 — interpolación multilineal completa para CLUT ICC 4D — 17/12/2026

- `Clut.eval()` sustituye la interpolación tetraédrica 3D más lineal 1D por interpolación multilineal de cuatro dimensiones, acumulando los 16 vértices de la celda.
- Se conserva soporte para rejillas anisotrópicas y se reutiliza un buffer de fracciones para evitar asignaciones por muestra durante conversiones raster.
- Nueva regresión no lineal con interacciones C×M×Y×K y dos canales de salida; verifica que las interacciones cruzadas se preservan y no solo las respuestas afines.
- Commits: implementación `5277d7c7db64f21123e76c684edd55dfcd0e76d1`; reutilización de workspace `93b6a56cb6efe6f736c09e7e382897a02b8f8937`; prueba `88a36401f1d974f4ce2b6bdd7b54f00473f3561c`; distribución ESM/CommonJS `40dc5bcdd36e995b60fb3779e75a0612e182239b`.
- GitHub Actions [#50087573353](https://github.com/CMarcos12/desarrollo2/actions/runs/50087573353): SUCCESS. Node.js 18/20/22/24 PASS; 272/272 pruebas en Node.js 18, 20 y 22; Node.js 24 PASS; veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X estructural y Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CI #2064 — aviso explícito para campos de paginación DOCX almacenados — 17/12/2026

- `Reader.warn()` informa una sola vez cuando `PAGE` o `NUMPAGES` aparecen en el cuerpo principal y se conserva su valor almacenado; la limitación queda expuesta a través de `DocxModel.warnings` y `convertDocx().warnings`.
- Los encabezados y pies siguen resolviendo los campos dinámicamente y no emiten ese aviso.
- Prueba de regresión para el aviso del cuerpo y su ausencia en encabezados.
- Commit funcional: `4b1876244ad80ad1769d137345098630a8bd8c11`; prueba: `edc5987e5ecb1af333b8c0fd102394ce72b545d9`; distribución ESM/CommonJS: `a4c9e2dc03758f28fbe59b7349532231695d26a7`.
- GitHub Actions [#50084820527](https://github.com/CMarcos12/desarrollo2/actions/runs/50084820527): SUCCESS. Node.js 18/20/22/24 PASS; 271/271 pruebas en Node.js 18, 20 y 22; veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X estructural y Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CI #2060 — campos PAGE/NUMPAGES DOCX seguros en cuerpo y encabezados — 17/12/2026

- Corregido el tratamiento de campos de paginación en `src/docx.ts`: el cuerpo principal conserva el resultado almacenado para `PAGE` y `NUMPAGES`, en lugar de emitir marcadores privados que no se sustituían durante el renderizado.
- Los encabezados y pies siguen resolviendo dinámicamente `PAGE` y `NUMPAGES` con el índice de página y el total final.
- Regresiones para campos simples y complejos, nombres similares (`PAGECOUNT`, `NUMPAGESX`), referencias `PAGEREF` y campos de encabezado.
- Commit funcional: `acb112dfc573ef5c970a24e5067dadae3d88787a`; pruebas: `48c70937e5790ba384c20d5c9ba87c60ff9719a2`; distribución ESM/CommonJS: `844999fae30bb27e45269f95067bd65af793dbfe`.
- GitHub Actions [#50083687634](https://github.com/CMarcos12/desarrollo2/actions/runs/50083687634): SUCCESS. Matriz Node.js 18/20/22/24 PASS; 271/271 pruebas en Node.js 18, 20 y 22; veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X estructural y Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Pendiente conocido: recalcular dinámicamente `PAGE` y `NUMPAGES` dentro del cuerpo principal; por ahora se conserva el valor almacenado en el DOCX.

## CI #2054 — campos PAGE/NUMPAGES y PAGEREF en DOCX — 17/12/2026

- Commit funcional y de regresión: `3ccf3c094b486b87c2253e6dff4e79d96ea0dc39`.
- `pageFieldToken()` identifica los nombres exactos `PAGE` y `NUMPAGES`; deja intactos los resultados almacenados de `PAGEREF` y otros campos con prefijos similares.
- Pruebas para campos simples y complejos, incluyendo `PAGE \\* MERGEFORMAT`, `NUMPAGES` y `PAGEREF`.
- Distribución ESM/CommonJS regenerada por CI: `91390286d5611b1cf486a3abb135851fea7d558d`.
- GitHub Actions [#50081876059](https://github.com/CMarcos12/desarrollo2/actions/runs/50081876059): SUCCESS. Node.js 18/20/22/24: PASS; 269/269 pruebas en Node.js 18, 20 y 22 (Node 24 también completó correctamente); veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CI #2050 — validación estructural de JPEG SOS — 17/12/2026

- Commit de implementación: `23f31f6e5a1e4a9e25b68156224667a49e4298f9`.
- Commit de corrección de fixtures: `f2d5f1079ad39c550c034f435c7bb667529cb216`. La primera ejecución reveló que el fixture negativo usaba dos componentes, no admitidos por el decodificador; se cambió a un fixture RGB de tres componentes sin debilitar el código de producción.
- Distribución ESM/CommonJS regenerada por CI: `e138a7b77fa04f617dcd32b7be2bde4fd2be2cdc`.
- GitHub Actions [#50080596954](https://github.com/CMarcos12/desarrollo2/actions/runs/50080596954): SUCCESS. Node.js 18/20/22/24: PASS (268 pruebas; logs explícitos 268/268 en Node 18, 20 y 22; Node 24 job completado correctamente); veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CI #2046 — validación de marcadores JPEG fuera de scans — 17/12/2026

- Commit funcional y de regresión: `c52a497273ba27f64ea1851f9775303100b18a48`.
- Se rechazan SOI duplicado, `FF00` fuera de scan y los ocho marcadores RST antes de SOS; se conserva la aceptación de cabeceras válidas.
- Distribución ESM/CommonJS generada por CI: `e7098ae648ad291db6b327ee1f5f8251479fa988`.
- GitHub Actions [#50077492744](https://github.com/CMarcos12/desarrollo2/actions/runs/50077492744): SUCCESS. Matriz Node.js 18/20/22/24: PASS, 267/267 pruebas; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CI #1966 — TAC JPEG CMYK y regresiones de sobreimpresión — 17/12/2026

- Commit funcional validado: `4c52bb19d75c626f6f23fd8714d9439972da3d12`.
- Node.js 18, 20, 22 y 24: 242/242 pruebas PASS en cada entorno.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- Preflight estructural PDF/X y Kura: PASS para PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Regresiones de sobreimpresión CMYK — 17/12/2026

- Se cubre la sobreimpresión automática de texto negro puro K, su desactivación explícita con `overprintBlackText: false`, y la activación independiente de `Separation` y `DeviceN` mediante `overprint: true`.
- Se comprueba que las tintas planas sin sobreimpresión conservan el comportamiento de knockout y no generan un estado gráfico de overprint.
- CI #1966: PASS en Node.js 18/20/22/24, con 242/242 pruebas en cada entorno. El test confirma que el texto negro puro K sobreimprime por defecto, que `overprintBlackText: false` lo desactiva y que Separation/DeviceN respetan su opción individual.

## Regresión de fallo de análisis TAC en JPEG CMYK — 17/12/2026

- Se añadió un JPEG CMYK con cabecera y flujo DCT conservables, pero con datos Huffman dañados, para cubrir el camino en el que el preflight no puede decodificar los píxeles.
- La regresión exige TAC `null`, advertencia explícita y conservación byte por byte del JPEG original. No se acepta un TAC estimado ni se altera el DCT.
- CI #1966: PASS en Node.js 18/20/22/24, con 242/242 pruebas en cada entorno. La regresión confirma TAC `null`, advertencia y conservación byte por byte cuando falla la decodificación.

## Preflight TAC en JPEG CMYK conservado — 17/12/2026

- El preflight medía TAC en JPEG CMYK cuando había conversión raster, pero no cuando el flujo DCT podía conservarse directamente.
- Ahora se analiza el raster CMYK para calcular el máximo TAC por píxel, manteniendo intactos los bytes JPEG originales y el filtro PDF `/DCTDecode`; no hay recomprensión ni cambio de calidad.
- Si el análisis no es posible, `images[].tac` permanece `null` y se agrega una advertencia específica. Se añadió regresión con JPEG Adobe YCCK.
- Modificación publicada; pendiente de CI.

## CI #1957 — TAC vectorial/texto y reporte de preflight — 17/12/2026

- GitHub Actions [#50040458444](https://github.com/CMarcos12/desarrollo2/actions/runs/50040458444): SUCCESS sobre el commit funcional/de pruebas `25d2728b0207cc2d4e53a4f245aa71249c64b1ab`.
- Node.js 18/20/22/24: 238/238 pruebas PASS en cada entorno; TypeScript compila correctamente.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- PDF/X: preflight estructural, qpdf y Kura PASS para X-1a:2003, X-3:2003 y X-4.
- Distribución ESM/CommonJS ya sincronizada en el commit generado por Node 24 `22b510a013adab3517b4d3c2b885e8c44abe871a`; no hubo cambios adicionales de distribución en #1957.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Preflight TAC vectorial y de texto — ampliación de regresión — 17/12/2026

- Se añade una regresión que confirma que los rellenos de glifos también alimentan `maxVectorTac`, no solo las formas geométricas.
- README documenta el alcance exacto: máximo por color individual, tintas Separation/DeviceN, umbral de advertencia y ausencia de composición geométrica de objetos superpuestos. El TAC de imágenes sigue en `images[].tac`.
- CI #1957 aprobó esta ampliación: 238/238 pruebas en Node.js 18/20/22/24; veraPDF y preflight PDF/X también PASS.

## Preflight TAC para vectores y tintas planas — 17/12/2026

- El informe `PreflightReport` incorpora `maxVectorTac`: máxima cobertura de tinta declarada por un único color vectorial/texto, incluyendo conversión CMYK gestionada por ICC y colorantes Separation/DeviceN.
- Se emite advertencia por encima de 330 %. Para Separation/DeviceN se suman los tints reales de los colorantes, no el color CMYK alternativo de previsualización.
- El informe aclara expresamente que este indicador no compone geometría ni suma objetos superpuestos; no equivale a un análisis TAC rasterizado de página completa. El TAC por píxel de imágenes permanece separado.
- Pruebas nuevas cubren CMYK 340 %, CMYK 210 %, una tinta plana al 85 % y DeviceN al 60 % + 55 %. Pendiente de CI.

## CI #1952 — validación de overprintBlackText — 17/12/2026

- Commit funcional `4ad15d89d58161617e6e80b4870b53981bcf7449`: GitHub Actions [#50039316571](https://github.com/CMarcos12/desarrollo2/actions/runs/50039316571) SUCCESS.
- Node.js 18/20/22/24: 237/237 pruebas PASS en cada entorno; build y sincronización ESM/CommonJS correctos.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- PDF/X: preflight estructural, qpdf y Kura PASS para X-1a:2003, X-3:2003 y X-4.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- El workflow generó el commit de distribución `7e2cc4adf0c20945df309cdcdd17ee43d624a6a6` para `dist/document.js` y `dist/cjs/document.js`.

## Validación runtime de sobreimpresión — 17/12/2026

- `PdfDocument` ahora valida explícitamente que `overprintBlackText` sea booleano. Antes, valores JavaScript como la cadena `"false"` eran truthy y podían activar sobreimpresión negra sin intención; `null` también pasaba silenciosamente como desactivado.
- Añadidas regresiones para rechazar cadena y null, y aceptar true/false. La política por defecto de CMYK/PDF/X no cambia.
- Pendiente de CI para esta modificación.

## CI #1950 — PDF/A con Separation y DeviceN validado externamente — 17/12/2026

- GitHub Actions [#50037980284](https://github.com/CMarcos12/desarrollo2/actions/runs/50037980284): SUCCESS.
- Node.js 18/20/22/24: 237/237 pruebas PASS en cada entorno.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b con fixtures que incluyen ahora tinta plana `Separation` y colorantes `DeviceN`, además de texto Unicode, fuentes incrustadas, gráficos y, en PDF/A-3b, archivo asociado.
- PDF/X: preflight estructural, qpdf y Kura PASS para X-1a:2003, X-3:2003 y X-4.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Distribución ESM/CommonJS sincronizada; no fue necesario un commit adicional de artefactos para este SHA.

## CI #1946 — alternativos PDF/A RGB — 17/12/2026

- Commit de código `e566742881896c2887bab5ea63ad613cd5801d38` más corrección de pruebas `feac7cf9fe73f2d6836c1a6f7d23091c96fddd80`: 237/237 pruebas PASS en Node.js 18/20/22/24.
- La regresión PDF/A de `Separation` y `DeviceN` pasa en los tres perfiles; veraPDF aprobó los fixtures estándar PDF/A-1b, PDF/A-2b y PDF/A-3b.
- Preflight PDF/X estructural y Kura aprobaron X-1a:2003, X-3:2003 y X-4.
- La ejecución veraPDF #1946 todavía no incluía tintas planas en sus fixtures externos. Esta tanda amplía los fixtures para que la próxima ejecución valide también `Separation` y `DeviceN`; no se atribuye todavía aprobación externa a esos casos.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## PDF/A — espacios alternativos RGB para tintas planas — 17/12/2026 (CI pendiente)

- `Separation` y `DeviceN` ahora serializan alternativos `/DeviceRGB` en PDF/A, coherentes con el OutputIntent sRGB de este generador; se evita dejar un alternativo `/DeviceCMYK` no caracterizado bajo esa condición de salida.
- `DeviceN` genera un FunctionType 4 de tres canales RGB para PDF/A (frente a cuatro canales CMYK en los perfiles de impresión), y sus colorantes `Separation` usan el mismo espacio alternativo RGB.
- Se añadieron regresiones para PDF/A-1b, PDF/A-2b y PDF/A-3b. La suite y veraPDF deben ejecutarse antes de considerar el cambio validado.

## CI #1942 — colisión real de caché ICC verificada — 17/12/2026

- Commit de prueba `a642688109a818ff31b7dc517149b4b6880df8af`: la regresión usa dos claves empaquetadas distintas (0 y 65536) que colisionan en la ranura 0 de la caché de 1024 entradas.
- GitHub Actions [#50036117075](https://github.com/CMarcos12/desarrollo2/actions/runs/50036117075) terminó SUCCESS.
- Node.js 18/20/22/24: compilación y suite de pruebas PASS en las cuatro versiones.
- veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- PDF/X estructural X-1a:2003, X-3:2003 y X-4 PASS; qpdf y Kura 1.4.1 PASS en los controles automatizados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Regresión ICC: colisión real de ranuras en la caché — 17/12/2026

- Se corrigió el fixture de `ColorTransform.convertBytes()`: los colores `[0,0,0,0]` y `[0,1,0,0]` tienen claves empaquetadas diferentes, pero ambas ocupan la misma ranura al aplicar `key % 1024`.
- La prueba ahora demuestra explícitamente esa colisión y compara el resultado por lotes con `convertColor()`, incluyendo repeticiones antes y después del reemplazo de ranura.
- Cambio de prueba pendiente de CI en Node.js 18/20/22/24; no se declara PASS hasta completar la nueva ejecución.

## Último ajuste de rendimiento ICC — validado en CI #1939

`ColorTransform.convertBytes()` mantiene una caché directa acotada de 1024 claves de color para reutilizar resultados aunque los píxeles iguales estén separados. La caché compara la clave completa para que las colisiones de índice solo causen reemplazo, nunca falsos aciertos. La regresión compara buffers con colores repetidos, no contiguos y claves que colisionan frente a `convertColor()`; también verifica que la entrada no se modifique, que las llamadas no compartan estado y que cada salida sea independiente.

- CI [#50034969396](https://github.com/CMarcos12/desarrollo2/actions/runs/50034969396) terminó SUCCESS para el commit de código/pruebas `dea3f893af81e2cb37de729dda19777b6ac50cfe`.
- Node.js 18/20/22/24: los cuatro jobs de compilación y pruebas terminaron SUCCESS; los logs detallados de Node 18/20/22 muestran 236/236 pruebas, cero fallos.
- veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- PDF/X estructural X-1a, X-3 y X-4 PASS. Kura 1.4.1 aceptó los tres fixtures positivos (findings=0) y rechazó los tres negativos (findings=1).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La documentación se actualizó después de ese run; el código y la regresión validados no cambiaron. No se publica un porcentaje de mejora: todavía no hay benchmark comparativo medido.
## Validación CI — ICC mAB asimétrico e identidad — 17/12/2026

- Run [#50031832294](https://github.com/CMarcos12/desarrollo2/actions/runs/50031832294) (#1926) terminó SUCCESS.
- Node.js 18/20/22/24: 235/235 pruebas PASS por versión; cero fallos y cero omitidas en los logs de Node 18/20/22, y jobs de las cuatro versiones completados con éxito.
- La nueva prueba de CLUT ICC v4 mAB CMYK 4D asimétrica y la identidad exacta origen=destino quedaron incluidas en la ejecución.
- Distribución ESM/CommonJS regenerada en el commit `b6ad8553aedc757a4abfdc5c470d753d80fa56be`; se verificó el fast path de identidad en `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`.
- veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- PDF/X estructural X-1a/X-3/X-4 PASS; qpdf --check PASS para los seis fixtures; Kura 1.4.1 aceptó los tres positivos con findings=0 y rechazó los tres negativos con findings=1.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## ICC: transformación identidad y CLUT mAB 4D asimétrica — 17/12/2026

- Se añadió una regresión de CLUT ICC v4 `mAB` CMYK 4D con rejilla asimétrica `[3,4,5,6]`, tres salidas afines independientes y tolerancia de cuantización PCS XYZ de 16 bits. Commit de prueba: `a5536d204a7d08c278203235837f27179b5f51f0`.
- `ColorTransform` detecta cuando origen y destino son la misma instancia de perfil: evita construir la CLUT muestreada 3D/4D y devuelve una copia exacta de los componentes/buffer, sin error de interpolación. Commit de código: `c8559ed62f720692a34bee271268c1b1d36202cd`.
- Añadida regresión que verifica identidad exacta para valores CMYK y bytes, además de comprobar que las salidas son copias independientes. Commit de prueba: `c8bdf1ca21197dba30fe5454c8779962a0b08e65`.
- CI pendiente para estos cambios; distribución y pruebas deben validarse en la próxima ejecución completa.

## ICC: CLUT mAB CMYK 4D con rejilla asimétrica — 17/12/2026

- Se añadió una regresión para perfiles ICC v4 CMYK con transformación `mAB` y CLUT 4D de rejilla `[3,4,5,6]`.
- La prueba usa tres salidas afines independientes que dependen de los cuatro ejes CMYK y verifica la conversión a PCS XYZ, con tolerancia acorde a la cuantización de 16 bits.
- Esta cobertura complementa la prueba 4D `mft2` y la prueba mAB/mBA CMYK anterior, que usaba rejillas uniformes de dos puntos.
- Commit de prueba: `a5536d204a7d08c278203235837f27179b5f51f0`.
- CI pendiente; no se declara aún aprobada esta regresión.

## Validación CI — cachés DOCX y normalización percentStacked — 17/12/2026

- Run [#50030437412](https://github.com/CMarcos12/desarrollo2/actions/runs/50030437412) (#1917): Node.js 18/20/22/24 PASS; 233/233 pruebas por versión.
- PDF/X estructural para X-1a, X-3 y X-4 PASS; qpdf PASS; Kura 1.4.1 aceptó los tres fixtures válidos con cero hallazgos y rechazó los tres negativos con un hallazgo por perfil.
- veraPDF PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La matriz Node 24 regeneró la distribución ESM/CommonJS en el commit `28dec625206707a06a90e09eec6cc192b6597da4`; se verificó que `dist/docx.js` contiene la alineación de series, selección del caché más completo y escalado percentStacked sin desbordamiento.
- La ejecución probó los cambios DOCX de esta tanda; el README se corrigió después para reflejar el soporte real de áreas 2D/percentStacked y la exclusión de área 3D.

## DOCX: normalización percentStacked sin desbordamiento — 17/12/2026

- La normalización por categoría escala primero los valores positivos y negativos antes de sumar; evita que datos finitos grandes desborden el denominador a `Infinity` y se conviertan erróneamente en cero.
- Se mantiene la normalización independiente de signos y el resultado cero para categorías sin magnitud positiva/negativa.
- Añadida regresión con magnitudes `1e308`, que deben producir `[50, -50]` por serie sin valores no finitos.
- Commits: código `0036d09999907de39cc93b470084fba8cabbb280`; prueba `89202aed78f862ffda9a4302f69d42eca44af826`; ajuste para evitar límites de argumentos al escalar muchas series `a1fc2d03e3348d5bd3af5f2eaaa8063c2d73a1f8`.
- CI pendiente para el HEAD que contiene esta corrección.

## DOCX: selección del caché de categorías más completo — 17/12/2026

- Cuando las series de un gráfico contienen cachés de categorías de distinta longitud, el parser conserva el más completo en vez de depender exclusivamente del primero.
- Añadida regresión donde el caché de la primera serie está truncado y el de la segunda contiene la tercera categoría.
- Commits: código `30ab08a50a9750832a50e97554293f12b4113224`; prueba `275381f971cfed3ff0ec9619d6d1c7d3e1b397c3`.
- CI de Node.js 18/20/22/24 pendiente para el HEAD posterior a esta ampliación.

## DOCX: alinear series con cachés OOXML de distinta longitud — 17/12/2026

- El parser de gráficos ahora completa con cero las muestras ausentes hasta alcanzar el número de categorías, evitando que una serie más corta provoque un fallo posterior en el renderizador.
- La alineación se aplica después de la normalización percentStacked, conservando los porcentajes de las categorías presentes y el cero para las muestras ausentes.
- Añadida regresión con tres categorías y una segunda serie que solo contiene dos valores; se verifica la salida alineada y que el gráfico agrupado pueda renderizarse.
- Commits: código `d1799fc9d28bfd756e96dcbf083fe32a5327e0ea`; prueba `ab19ef6f27efb1c0d16decadab7d02dfc9ab4fdf`.
- CI de Node.js 18/20/22/24 pendiente para estos commits; no se declara todavía PASS.

## Cobertura adicional percentStacked — 17/12/2026

- La prueba OOXML ahora verifica normalización también al parsear `areaChart`, además de barras.
- Se comprueba que `lineChart` con `percentStacked` se omita con advertencia específica, en lugar de aplicar una semántica no implementada.
- La categoría C tiene suma total cero y permanece en cero, sin división por cero.
- Prueba ampliada: `a583083e7c4cd4cf220601a0ff209f4f08bdbbba`.
- La corrección de compilación está en `fe4d9a6b0f096736d1e6ac0dcc08ec1a11f61fe0`; pendiente CI nuevo para ese HEAD actualizado.

## Diagnóstico CI percentStacked — actualización 17/12/2026

- CI #1877 (`49953394217`) falló en Node 18/20/22/24 durante compilación: `src/document.ts(1589,30)`, propiedad `percent` no existente en las opciones de `barChart`.
- Causa: un reemplazo amplio añadió accidentalmente `%` al eje del gráfico simple. Se corrigió: el `barChart` simple vuelve a usar números sin porcentaje; el eje vertical de `groupedBarChart` y los ejes de área usan `%` cuando corresponde.
- Prueba extendida con categoría de suma cero, además de positivas/negativas. Commits `6e3feede...` y `fe4d9a6b...`.
- Nueva ejecución para la corrección pendiente de aparecer; no se declara build/test PASS.

## DOCX percentStacked — 17/12/2026

- [x] Normalización por categoría, separando sumas positivas y negativas.
- [x] Series positivas suman +100 %; series negativas suman −100 %; categoría con total cero queda en cero.
- [x] Propiedad `percent` propagada a barras horizontales, verticales y áreas para etiquetar ejes con `%`.
- [x] Se rechaza con advertencia `percentStacked` para tipos distintos de barras/áreas.
- [x] Prueba OOXML verifica cálculo `[30,-2]` + `[70,-6]` → `[30,-25]` + `[70,-75]`, más unidades porcentuales en ambos renderizadores.
- [ ] CI Node 18/20/22/24 y validación de artefactos pendientes.

## CI más reciente y tratamiento de area3D — 17/12/2026

- Run #1868 (`49952814126`) terminó `cancelled` antes de publicar jobs, tras nuevos commits en la rama.
- Se añadió aviso específico para `c:area3DChart` y una prueba que exige dicho aviso; no se aplana a 2D.
- Nueva ejecución #1871 (`49952935852`) para el commit de prueba `8d7a0494d20ffb312199cfcba2944a2c02f2f83d`, estado `pending` al registrar este punto.
- Run #1862 (`49952504442`) sigue siendo un fallo real histórico: 223/226 pruebas, con los tres fallos diagnosticados y corregidos en fixtures; la corrección espera confirmación de nueva CI.

## CI y límites de gráficos de área — actualización 17/12/2026

- CI #1862 (`49952504442`) terminó FAIL en Node 18/20/22/24: 223/226 pruebas; los tres fallos se analizaron en logs. Dos pruebas no proporcionaban fuente a PdfDocument; una todavía esperaba que el área se omitiera. Se corrigieron los fixtures con DejaVu Sans y se actualizó la expectativa.
- Nueva ejecución #1868 (`49952814126`) disparada por el commit `4e02c8fd358ac2e9f73637d51d6407d09e8849f2`; al último chequeo estaba `pending`.
- Los gráficos de área 3D se excluyen expresamente del renderizador 2D; prueba nueva para impedir la pérdida silenciosa de profundidad.

## Diagnóstico y corrección de CI #1862 — 17/12/2026

- La ejecución #1862 terminó con fallo en Node.js 18, 20, 22 y 24: 223/226 pruebas pasaron y fallaron tres pruebas de regresión nuevas.
- Dos pruebas de renderizado creaban `PdfDocument` sin proporcionar fuente, aunque el renderizador necesita una fuente para las etiquetas. Se corrigieron los fixtures para usar DejaVu Sans instalado por el workflow.
- La tercera prueba todavía esperaba que los gráficos de área se omitieran, expectativa obsoleta tras implementar su soporte. Se retiró ese caso del test de exclusión y se mantiene la prueba específica de renderizado de áreas.
- Corrección de pruebas publicada: `ba84e56b44ebf4246e9fd3ea36a254e9231f3c8a`. Reejecución CI para este commit pendiente de aparecer en GitHub Actions; no se declara PASS todavía.

## CI de gráficos de área — ejecución en curso

- GitHub Actions ejecuta `MiConversorPDF verification` #1862 (run ID `49952504442`), disparada por la prueba `702ba39d65ce0658ef37735a4a8ae89e6f5998d7`.
- Última consulta: los jobs Node.js 18, 20, 22 y 24 estaban ejecutando `Compile TypeScript and run JavaScript tests`; aún no hay conclusión.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## DOCX: renderizado de gráficos de área — 17/12/2026

- [x] Implementado `PdfDocument.areaChart` con relleno de áreas, línea de contorno, eje cero y leyenda.
- [x] Soporte de área estándar y apilada, con acumulación independiente de valores positivos y negativos.
- [x] Parser OOXML reconoce `areaChart` y `area3DChart`; propaga `stacked` al renderizador.
- [x] Añadidas pruebas de conversión OOXML para ambos modos y comprobación de geometría PDF diferenciada.
- [ ] Suite completa, compilación TypeScript y validadores externos pendientes de ejecución verificable.
- [ ] Los gráficos `percentStacked` siguen sin soporte deliberadamente, hasta implementar normalización 100 % por categoría.
- Commits: `782d12083e726d4a9549791647d35b4c8bc45fd6`, `28d836373a9f90846388fd072ab04b473d611fb6`, `702ba39d65ce0658ef37735a4a8ae89e6f5998d7`.

## CI de la tanda DOCX — 17/12/2026

- GitHub Actions ha creado la ejecución `MiConversorPDF verification` #1860 (run ID `49952260665`) para el PR #5, asociada al commit `92f462a443884a4a7dc6951ee121cdda85bea3b6`.
- Estado observado al cierre de esta tanda: `pending`; todavía no hay jobs publicados. No es un resultado PASS ni FAIL y no permite afirmar que build/tests hayan terminado.

## DOCX: prevenir representación engañosa de gráficos — 16/12/2026

- [x] Los gráficos de área ya no se reinterpretan como líneas.
- [x] Los gráficos de barras apiladas al 100% se omiten hasta implementar la normalización porcentual; advertencia específica al usuario.
- [x] Pruebas de regresión añadidas para ambos casos OOXML.
- [ ] Build TypeScript y suite completa pendientes: no hay ejecución de GitHub Actions ni estado de checks devuelto para esta tanda.
- Commits: parser `add861662aacb921f2a309d64f69a6237e51098f`; pruebas `6c38720af1553332ddf2330c12aae77f74b24fdd`.

## DOCX: renderizado fiel de barras horizontales — 16/12/2026

- [x] `ChartSpec` conserva `orientation: horizontal|vertical` para gráficos de barras.
- [x] `PdfDocument.groupedBarChart` incorpora renderizado horizontal real, incluidos valores positivos/negativos y series agrupadas o apiladas.
- [x] `drawChart` propaga la orientación leída de OOXML (`c:barDir val="bar"`).
- [x] Prueba añadida: parsea un gráfico OOXML horizontal y compara las salidas PDF horizontal/vertical y agrupada/apilada, con varias series y valores negativos.
- [ ] Build TypeScript, suite completa y validadores externos pendientes: el conector GitHub no ha devuelto ejecuciones de Actions para los commits de esta tanda. No marcar como verificado hasta obtener CI real.
- Commits: renderer `57c45662a58e650ccca29b1fee3f6c2b3ad946a4`; parser `91a1b845b3329e9792683e48040612199ce44d3c`; test `6e1336f77e428e9b02398a1d7f6bb0b34fff1bd8`; cobertura agrupada/apilada `5374c3ec625df98806e0d803feef6ef81a79a6b8`; ajuste de márgenes `aed2f009b8903aa105a5466b47c7982e5c6ab420`.

## DOCX: evitar conversiones engañosas de gráficos — 16/12/2026

- [x] Se retiró `scatter` y `radar` de la ruta que los interpretaba como gráficos de líneas; se mantiene soporte declarado para barras, líneas, áreas y circulares.
- [x] Añadida prueba de integración con paquetes OOXML mínimos para ambos tipos, verificando ausencia de bloque de gráfico incorrecto y aviso explícito.
- [ ] CI de Node.js 18/20/22/24 y validadores PDF/A/PDF/X pendiente para esta tanda. No se marca como verificada hasta completar la ejecución.
- Commits: código `02261768a5cf3bd7fa137129852290557a82a343`; regresión `5b6a5d994dc5eab24b0572dd61dbcec9c1c10e32`.

## ICC BPC: comprobación del punto negro aplicado — 16/12/2026

- [x] La prueba de integración verifica que `bkpt` ICC v2 solo se usa para intención relativa y que el punto negro se neutraliza sobre el eje PCS D50.
- [x] La misma regresión verifica que un perfil sin `bkpt` deriva el punto negro desde el negro del dispositivo.
- [x] Para perceptual/saturation el punto negro se obtiene de la LUT de esa intención; ICC v4 no consume el tag heredado. Se conserva validación, cacheado y rechazo de tags malformados.
- [x] Casos límite añadidos: tag opcional ausente, `bkpt` truncado y tag heredado presente en ICC v4 (se ignora).
- [x] BPC para ICC v4 perceptual/saturation: perfiles LUT usan el negro de referencia PRMG; perfiles RGB matrix/TRC comparten el negro relativo.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## PNG: intención sRGB aplicada a la conversión ICC — 16/12/2026

- [x] Mapeo del chunk `sRGB`: 0→perceptual, 1→relative, 2→saturation y 3→absolute.
- [x] `pngInfo()` y `decodePng()` exponen el intent efectivo para la ruta de conversión raster ICC.
- [x] La precedencia de color se mantiene: `cICP` > `iCCP` > `sRGB`; no se propaga un intent de un chunk que quedó desplazado por otro de mayor prioridad.
- [x] Prueba de integración con perfiles CMYK de salida cuyas LUT B2A producen muestras distintas por intención; comprobación de los bytes finales de los XObjects.
- [x] CI [#49930533613](https://github.com/CMarcos12/desarrollo2/actions/runs/49930533613): build/type tests y 212/212 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4, qpdf y Kura PASS.

## BMP V5: bV5Intent y transformación ICC por imagen — 16/12/2026

- [x] Interpretación de `bV5Intent`: BUSINESS→perceptual, GRAPHICS→saturation, IMAGES→relative y ABS_COLORIMETRIC→absolute.
- [x] Valor cero conservado como intención no especificada; valores no definidos rechazados explícitamente.
- [x] Propagación de la intención desde el decodificador BMP hasta la transformación raster ICC; la caché separa perfiles/intenciones/BPC.
- [x] BPC automático condicionado a intención relative, sin sobreescribir un valor explícito configurado en el documento.
- [x] Añadidas pruebas de muestras CMYK reales con LUT B2A distintas, mapeo de los cuatro valores, rechazo de valores inválidos y precedencia de BPC explícita.
- [x] CI [#49929832667](https://github.com/CMarcos12/desarrollo2/actions/runs/49929832667): build/type tests y 211/211 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4, qpdf y Kura PASS.
- [x] La primera CI detectó que el fixture de prueba pasaba el nombre de intent en vez del código numérico; corregido antes de la ejecución satisfactoria #49929832667.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## ICC CMYK: CLUT mAB/mBA de cuatro canales — 16/12/2026

- [x] Añadida fixture ICC v4 CMYK con A2B0/mAB y CLUT 4 a 3.
- [x] Añadida fixture ICC v4 CMYK con B2A0/mBA y CLUT 3 a 4.
- [x] Verificada la interpolación 4D y la conversión en ambos sentidos con valores de referencia conocidos y tolerancia de cuantización PCS.
- [x] CI #1773: Node.js 18/20/22/24 PASS, 210/210 pruebas; veraPDF PDF/A-1b/2b/3b PASS; qpdf, preflight estructural PDF/X-1a/3/4 y Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## ICC v4: cobertura directa de transformaciones mAB/mBA — 16/12/2026

- [x] Añadidas fixtures sintéticas independientes para A2B0/mAB y B2A0/mBA con curvas compartidas y matriz 3×3 más offset.
- [x] Verificada la conversión dispositivo→PCS XYZ y PCS XYZ→dispositivo, con tolerancia explícita por la cuantización PCS de 16 bits.
- [x] Añadida regresión negativa para offsets que apuntan al interior del payload de una curva.
- [x] CI #1773: matriz Node.js 18/20/22/24 y suite completa PASS; validación veraPDF y PDF/X estructural/Kura PASS.

## BMP V5: componentes CIEXYZ 2.30 con signo — 16/12/2026

- [x] Corregida la validación de `LCS_CALIBRATED_RGB` para respetar el formato CIEXYZ 2.30 con signo: se admiten coordenadas negativas representables en lugar de restringirlas erróneamente a valores no negativos.
- [x] Añadida regresión con endpoints XYZ negativos, generación/lectura del perfil ICC y evaluación colorimétrica finita.
- [x] CI #1773: matriz Node.js 18/20/22/24, 210/210 pruebas, veraPDF y preflight PDF/X estructural/Kura PASS.

## BMP V5: validación del espacio de color declarado — 16/12/2026

- [x] Aceptar `LCS_sRGB` y `LCS_WINDOWS_COLOR_SPACE` (espacio predeterminado de Windows, definido como sRGB) sin perfil incrustado.
- [x] Mantener `PROFILE_EMBEDDED` con validación de offsets, límites y tamaño declarado.
- [x] Rechazar tipos de espacio de color desconocidos en vez de suponer sRGB; `LCS_CALIBRATED_RGB` se implementa y valida en la sección específica posterior.
- [x] Ignorar `bV5ProfileData`/`bV5ProfileSize` cuando el tipo no sea `PROFILE_EMBEDDED` ni `PROFILE_LINKED`, como indica BITMAPV5HEADER.
- [ ] CI Node.js 18/20/22/24 y preflight veraPDF/PDF/X pendientes para este cambio.

## Validación integral de la tanda PNG / BMP V5 / JPEG ICC — CI #1715 (16/12/2026)

- Commit fuente probado: `68a05e317f05c38c3cdad9d9e26a76440eac08a5`; GitHub Actions [#49893129781](https://github.com/CMarcos12/desarrollo2/actions/runs/49893129781): SUCCESS.
- Distribución ESM/CommonJS regenerada por Node 24 en `49ea4eb85c7ad4854b00ffd938bd605b641d6b41`.
- Node.js 18, 20, 22 y 24: PASS, 203/203 pruebas en cada versión, cero fallos.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- qpdf y preflight estructural PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: PASS.
- Kura 1.4.1: aceptó los tres fixtures válidos con cero hallazgos y rechazó los tres negativos con un hallazgo por perfil.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## JPEG: integridad de perfiles ICC APP2 — 16/12/2026

- [x] Rechazo de identificador ICC APP2 sin terminador NUL.
- [x] Rechazo de fragmentos truncados, duplicados, con conteos incoherentes o secuencias incompletas.
- [x] Conservada la reconstrucción de perfiles válidos fragmentados y recibidos fuera de orden.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## BMP V5: gestión ICC del raster — 16/12/2026

- [x] Lectura de perfiles `PROFILE_EMBEDDED` en BITMAPV5HEADER de 124 bytes.
- [x] Conversión del offset relativo al DIB a la posición absoluta del archivo BMP.
- [x] Validación de tamaño, límites y ausencia de solapamiento con los píxeles.
- [x] Rechazo explícito de perfiles `PROFILE_LINKED` que requerirían resolver rutas externas.
- [x] Regresión de CMYK estricto: el raster usa el perfil ICC BMP como origen y coincide con la transformación RGB→CMYK esperada.
- [ ] CI Node.js 18/20/22/24 y preflight PDF/A/PDF/X pendiente para este commit.

## PNG: rechazo de perfiles iCCP malformados — 16/12/2026

- [x] Validación del nombre del perfil PNG (1–79 bytes, caracteres permitidos y espacios).
- [x] Rechazo explícito de métodos de compresión iCCP no soportados.
- [x] Rechazo de flujos zlib inválidos o truncados en `pngInfo()` y `decodePng()`; no se degrada silenciosamente a una imagen sin perfil.
- [x] Regresiones positivas existentes conservan la lectura de perfiles ICC bien comprimidos y el diagnóstico posterior de perfiles ICC semánticamente inválidos.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Validación integral de la tanda GIF / ICC — CI #1705 (16/12/2026)

- [x] HEAD fuente probado: `b530836fd37f44322db912483346f3186fcf5049`; CI [#49890121027](https://github.com/CMarcos12/desarrollo2/actions/runs/49890121027): SUCCESS.
- [x] Node.js 18, 20, 22 y 24: PASS; 200/200 pruebas en cada versión.
- [x] veraPDF: PASS para los perfiles PDF/A configurados (1b, 2b y 3b).
- [x] Preflight PDF/X estructural para X-1a, X-3 y X-4: PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- [x] El test de extensión GIF truncada, corregido en `b530836`, pasó en esta ejecución. Los fallos de runs #1703 y #1704 pertenecen a commits anteriores con el fixture defectuoso; no representan el HEAD validado.
- [x] La automatización regeneró ESM/CommonJS en el commit `2c9bba7d06bfe6d9d436162168e7b0cbb67e65ee`.
- Nota: el run #1706 del workflow auxiliar de extracción quedó en `action_required`; no sustituye ni invalida la CI de validación #1705.

## Validación integral CI — run #1686 (16/12/2026)

- Commit fuente probado: `b6ffa77d918b4dd593a6bf8b9fba7ecbd928beea`; run [#49883051391](https://github.com/CMarcos12/desarrollo2/actions/runs/49883051391): SUCCESS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Preflight PDF/X estructural para X-1a, X-3 y X-4: PASS; qpdf y Kura 1.4.1 aceptaron los positivos y rechazaron los negativos.
- veraPDF PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Distribución ESM/CommonJS regenerada y comprobada en el HEAD `9a2a951e5e8e45245ff7d7020e0de171c7febb34`.

- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

- La ejecución #1682 detectó una carrera en Node.js 22: el límite de 50 ms podía terminar el proceso de prueba antes de que el ejecutable simulado registrara su invocación. El runner productivo no falla por ello; la aserción del test era demasiado sensible al arranque del proceso hijo.
- Se amplía el timeout exclusivo del test a 1000 ms, igual que la prueba equivalente de Kura. Se mantiene la comprobación de terminación forzada y diagnóstico ETIMEDOUT; el timeout predeterminado del producto no cambia.
- La prueba estabilizada pasó en la CI #1686 junto con la suite completa en Node.js 18/20/22/24.

## JPEG: presupuesto agregado de memoria de decodificación — 16/12/2026

- [x] Antes de reservar coeficientes, planos IDCT y salida intercalada, el decodificador calcula el pico combinado de memoria y rechaza imágenes cuyo muestreo y padding excedan 180 MiB.
- [x] La comprobación cubre también imágenes muy estrechas/altas: el límite de píxeles por sí solo no impedía que factores de muestreo válidos generasen planos internos mucho mayores que el raster visible.
- [x] Añadida regresión de 65535 × 183 píxeles, cuatro componentes 4:4:4, dentro del límite de píxeles pero fuera del presupuesto de memoria. La ruta JPEG pequeña válida continúa decodificándose.
- [x] CI #1686 aprobada sobre el commit fuente `b6ffa77d918b4dd593a6bf8b9fba7ecbd928beea`; 198/198 pruebas en Node.js 18/20/22/24. Las distribuciones ESM/CommonJS se regeneraron en `9a2a951e5e8e45245ff7d7020e0de171c7febb34`.

## BMP: máscara alpha solo en cabeceras que la definen — 16/12/2026

- [x] El decodificador ya no interpreta el cuarto DWORD posterior a una cabecera BITMAPINFOHEADER de 40 bytes como máscara alpha. Ese formato aporta tres máscaras RGB; la máscara alpha se lee del campo explícito de las cabeceras DIB V3 o posteriores.
- [x] Regresión para un BMP BI_BITFIELDS de 32 bits con cabecera de 40 bytes y un DWORD no cero entre las máscaras RGB y los píxeles; el byte reservado ya no se convierte en transparencia. Se conserva la prueba positiva de alpha explícito en cabecera V3.
- [x] GitHub Actions run [#49921041138](https://github.com/CMarcos12/desarrollo2/actions/runs/49921041138), commit de código `79ec7e8a3fa9392083f6e1c5139829db9a459415`: Node.js 18/20/22 207/207; Node.js 24 PASS; PDF/X estructural 1a/3/4 PASS; Kura 1.4.1 PASS; veraPDF PDF/A-1b/2b/3b PASS. Distribución ESM/CommonJS sincronizada en `27a5a8728a52dc9b7c55351f8a76d9f4e4b746da`.
- [ ] `bV5Intent` todavía no se traduce a un intent de transformación por imagen; por ahora rige el intent de gestión de color configurado en el documento.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## JPEG: precisión de muestra coherente con el PDF — 16/12/2026

- [x] El lector de cabecera rechaza JPEG con precisión distinta de 8 bits por componente. El escritor declara /BitsPerComponent 8 y el decodificador raster implementa IDCT de 8 bits; aceptar un SOF de 12 bits habría producido un XObject con metadatos contradictorios o una conversión incorrecta.
- [x] Regresiones negativas para precisión 12 bits y precisión cero; se conserva la cobertura de JPEG de 8 bits.
- [ ] CI del nuevo HEAD pendiente; la corrección no se considera validada hasta completar la matriz Node.js 18/20/22/24 y los preflight aplicables.

## Memoria: caché LRU de transformaciones ICC — 16/12/2026

- [x] La caché por documento está limitada a ocho transformaciones ICC; un hit refresca la posición LRU y la inserción al alcanzar el límite expulsa la entrada menos reciente.
- [x] Prueba de regresión con diez perfiles de origen y verificación de tamaño, reutilización y expulsión determinista.
- [x] CI #49880779781 (run 1678): Node.js 18/20/22/24 PASS; 198/198 pruebas por matriz; PDF/X estructural y Kura 1.4.1 PASS (positivos con cero hallazgos, negativos rechazados); veraPDF PDF/A-1b/2b/3b PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## JPEG/YCCK: inspección de XObjects PDF comprimidos — 16/12/2026

- [x] Añadido un inspector de pruebas que localiza el diccionario /Subtype /Image y evita confundir recursos de página u otros objetos con el stream de imagen.
- [x] El inspector contempla longitudes de stream directas o indirectas y descomprime /FlateDecode antes de comparar los bytes raster con la conversión ICC esperada.
- [x] GitHub Actions #49878968103 (run 1673), código `411d1730c459078490430cab76d75dcb800aa110`: Node.js 18/20/22/24 PASS; 197/197 pruebas en Node.js 18. PDF/X estructural + Kura 1.4.1 PASS para X-1a/X-3/X-4 (positivos sin hallazgos y negativos rechazados); veraPDF PDF/A-1b/2b/3b PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## JPEG: reconstrucción de perfiles ICC APP2 fragmentados — 16/12/2026

- [x] Añadida una regresión positiva que divide un perfil CMYK ICC entre dos segmentos APP2 y los inserta en orden físico inverso; la prueba exige reconstituirlo según sus números de secuencia.
- [x] Añadidas regresiones negativas para fragmento faltante, secuencia duplicada, cantidad inconsistente, secuencia cero y secuencia fuera del total declarado.
- [ ] CI del nuevo HEAD pendiente; no se declara validación hasta completar la matriz Node.js y los preflight.

## JPEG Adobe YCCK: conversión ICC de origen a destino — 16/12/2026

- [x] Añadida una regresión con perfil CMYK ICC incrustado en APP2 y perfil CMYK de salida distinto.
- [x] La prueba compara los bytes del stream ICCBased del PDF con la transformación CMYK de origen → CMYK de destino ejecutada directamente por `ColorTransform`.
- [ ] CI de las pruebas YCCK/ICC ampliadas pendiente.

## JPEG Adobe YCCK con perfil ICC incrustado — 16/12/2026

- [x] Añadida una regresión que construye un JPEG YCCK con perfil CMYK ICC en APP2 y verifica la reconstitución de los fragmentos ICC.
- [x] La prueba compara los bytes RGB del stream PDF con el resultado directo de `ColorTransform` CMYK ICC → sRGB.
- [x] La integración usa dos fragmentos APP2 insertados en orden físico inverso, por lo que valida la reconstrucción ICC dentro de `PdfDocument.image()`, no solo en `jpegInfo()`.
- [ ] CI de los tests YCCK/ICC de integración pendiente; no se declara validación hasta finalizar la ejecución.

## Integración JPEG Adobe YCCK → PDF RGB — 16/12/2026

- [x] Añadida una prueba de integración de `PdfDocument.image()` con un JPEG Adobe YCCK realista y decodificable.
- [x] La prueba verifica el informe de imagen, el espacio de color del XObject y los bytes RGB del stream PDF: CMYK decodificado [127,127,127,127] → RGB [64,64,64].
- [ ] CI del nuevo HEAD pendiente; no se considera validada la integración hasta completar la matriz y los preflight.

## JPEG: corrección de conversión Adobe YCCK a CMYK — 16/12/2026

- [x] Corregida la decodificación Adobe YCCK: tras convertir YCbCr a RGB intermedio, ahora se invierten los tres canales para recuperar CMY; también se invierte K según la codificación Adobe.
- [x] Añadido un fixture JPEG YCCK decodificable con APP14 transform=2 y una prueba que verifica los cuatro canales CMYK resultantes.
- [x] CI #49874867802 (run 1653) completado correctamente para el código y las pruebas YCCK: Node.js 18/20/22/24 PASS; PDF/A veraPDF 1b/2b/3b PASS; PDF/X estructural + Kura PASS.
- [x] La automatización compiló y publicó ESM/CommonJS en el commit `f897dd685d06c844cf22f3b1a99f2513cc42bbd9`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Validación defensiva de tintas planas y DeviceN — 16/12/2026

- [x] La serialización de `Separation` revalida los objetos `SpotColor` estructurales con la misma validación que la factoría: nombre imprimible, alternativo CMYK, tint finito en [0,1] y tipo de sobreimpresión.
- [x] La serialización de `DeviceN` vuelve a validar nombres, cantidad de colorantes, alternativos, tints y sobreimpresión; exige arrays reales y no convierte cadenas/iterables en nombres de tinta.
- [x] Añadidas regresiones para tinta plana con tint fuera de rango, DeviceN con `NaN` y nombres de colorantes dispersos.
- [x] Distribuciones ESM y CommonJS sincronizadas por la automatización de build.
- [ ] CI #49874111311 (run 1645) permanece en cola/pending; no se declara validado hasta completar la ejecución y sus preflight.

## ICC: rechazo de canales ausentes en entradas dispersas — 16/12/2026

- [x] Corregidos tres puntos de entrada que validaban arrays con `Array.prototype.some()`: `IccProfile.toXyz()`, `ColorTransform.convertColor()` y la validación PCS XYZ usada por `fromXyz()`.
- [x] Ahora se inspecciona cada canal obligatorio y se rechazan huecos dispersos antes de evaluar LUT/CLUT o convertir colores.
- [x] Regresiones añadidas para RGB de entrada disperso, XYZ disperso y conversión RGB→CMYK mediante `ColorTransform`.
- [x] CI #49873174900 (run 1643): matriz Node.js 18/20/22/24 PASS; PDF/A veraPDF PASS para 1b/2b/3b; PDF/X estructural + Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## RGB: rechazo de componentes ausentes en arrays dispersos — 16/12/2026

- [x] La validación de componentes ya no usa `Array.prototype.some()`, que omite posiciones vacías; recorre cada índice y rechaza huecos, `undefined`, `NaN` e infinitos.
- [x] Añadidas regresiones para tripletes RGB dispersos y con componentes no definidos.
- [x] Sincronizados `src/color.ts`, `dist/color.js` y `dist/cjs/color.js`.
- [x] CI #49872091153 (run 1642) sobre HEAD `e5125f2b285ec83ad2f0107031d844d79dcca3ca`: Node.js 18/20/22/24 PASS; PDF/A veraPDF PASS para 1b/2b/3b; PDF/X estructural + Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## ICC mBA: matriz no identidad con PCS Lab — 16/12/2026

- [x] La regresión anterior comprobaba únicamente que el parser aceptara la combinación mBA + matriz + PCS Lab; se fortaleció para que el resultado de color dependa de la matriz.
- [x] El fixture sintético hace que la primera salida CLUT dependa del eje L*: compara la transformación con matriz identidad frente a una matriz que duplica L* y comprueba el cambio observable en el canal de salida.
- [ ] La nueva regresión está publicada en el commit `0bb3264e3a43e102682341895d976ed69ebf0633`; no hay todavía una ejecución CI asociada a este SHA. No se marca como aprobada.
- [ ] Ejecutar build y suite Node.js 18/20/22/24, además de los preflight PDF/A y PDF/X, cuando se genere una ejecución para este HEAD.

## ICC: aislamiento del perfil y rangos del directorio de tags — 16/12/2026

- [x] Regresión de instantánea privada: mutar el Buffer de entrada tras el parseo no cambia el perfil validado; mutar el Buffer devuelto por `IccProfile.buf` tampoco altera lecturas posteriores.
- [x] Regresión del directorio ICC: se permite que dos tags compartan exactamente el mismo bloque de datos, pero se rechaza el solapamiento parcial de rangos.
- [x] CI #49844867234 sobre HEAD `2f8f001756bd03dd25f1787bf99c61eff8562433`: matriz Node.js 18/20/22/24 PASS; preflight PDF/X estructural PASS; veraPDF PDF/A PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Tests: `test/icc-pdfx-class.test.js`.
- CI #49848510267 sobre el HEAD intermedio `3978ad89`: FAIL en la carga de `test/smoke.test.js` por una expresión regular inválida de una prueba experimental de matriz Lab; esa prueba y su validación de código se retiraron. El HEAD actual contiene una regresión distinta que acepta matriz mBA no identidad con PCS Lab; CI nueva pendiente.
- Se ampliaron las pruebas mAB/mBA para rechazar precisión CLUT no soportada y dimensiones de rejilla inferiores al mínimo; CI del nuevo test pendiente.
- Se añadió un perfil RGB ICC sintético con LUT `mAB` A2B válida para comprobar la secuencia A-curves → CLUT → M-curves → B-curves y la decodificación PCS XYZ; CI pendiente.
- Se añadió una regresión que confirma que una matriz no identidad en una LUT `mBA` puede usarse con PCS Lab; el formato mAB/mBA es independiente de la firma PCS. CI pendiente.

## JPEG: validación estricta del identificador ICC APP2 — 16/12/2026

- [x] El lector exige el identificador APP2 completo: `ICC_PROFILE` seguido del byte NUL; una coincidencia de prefijo sin ese terminador ya no desplaza silenciosamente los campos de secuencia, cantidad y datos.
- [x] Se rechazan como perfil ausente/inválido los segmentos ICC reconocibles pero truncados antes de aportar datos.
- [x] Regresión positiva para un fragmento APP2 válido y negativas para terminador ausente y cabecera de fragmento truncada.
- [x] CI #49844867234 sobre HEAD `2f8f001756bd03dd25f1787bf99c61eff8562433`: build y suite de la matriz Node.js 18/20/22/24 PASS; preflight estructural PDF/X y veraPDF PDF/A PASS.
- Código: `src/jpeg.ts`; prueba: `test/smoke.test.js`.

## ICC CLUT: inmutabilidad de la rejilla y verificación de la tanda — 16/12/2026

- [x] Se amplió la regresión de aislamiento para comprobar que `Clut.grid` es una instantánea congelada en tiempo de ejecución y rechaza mutaciones directas, además de no reflejar cambios del array original.
- [x] La ejecución GitHub Actions #49840597834 sobre el HEAD anterior terminó en `success`: matriz Node.js 18/20/22/24; preflight PDF/X estructural, qpdf y Kura 1.4.1; veraPDF PDF/A-1b/2b/3b.
- [ ] La nueva aserción de inmutabilidad requiere su propia ejecución CI; no se marca todavía como aprobada.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Test: `test/icc-clut.test.js`.

## ICC CLUT: aislamiento del getter de muestras — 16/12/2026

- [x] Nueva prueba modifica el `Float32Array` devuelto por `Clut.data` y comprueba que las muestras internas y el resultado de interpolación permanecen intactos.
- [x] CI #49840597834 (HEAD `44d28fa`) completó con éxito la matriz Node.js 18/20/22/24, PDF/A con veraPDF y PDF/X estructural con qpdf/Kura; la prueba del getter defensivo estaba incluida.
- [ ] La nueva aserción de rejilla congelada en tiempo de ejecución, añadida después de esa ejecución, queda pendiente de su propia CI.
- Test: `test/icc-clut.test.js`.

## ICC CLUT: regresión de buffers sobredimensionados — 16/12/2026

- [x] Se añadió una prueba que entrega un buffer caller-owned de 1.000.000 de muestras a una CLUT que solo requiere dos; el constructor debe rechazarlo por longitud antes de realizar la copia defensiva.
- [x] La regresión de buffer sobredimensionado quedó incluida en CI #49840597834: matriz Node.js 18/20/22/24 y jobs de preflight PDF/A/PDF/X completados con éxito.
- La implementación valida la cantidad esperada antes de copiar. La prueba cubre el rechazo funcional, no mide directamente el pico de memoria.
- Test: `test/icc-clut.test.js`.

## ICC CLUT: validación previa a copia y buffers sin duplicación — 16/12/2026

- [x] El constructor calcula y valida la cantidad esperada de muestras antes de copiar el `Float32Array` público; evita duplicar buffers desproporcionados que luego serían rechazados.
- [x] Se mantiene la copia defensiva para entradas públicas y se permite transferir únicamente buffers recién creados por el parser ICC.
- [x] Prueba negativa añadida para un buffer de entrada sobredimensionado respecto de una CLUT pequeña.
- [x] La tanda anterior (#1574) aprobó Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b y preflight estructural PDF/X-1a/3/4 con Kura 1.4.1. La presente corrección y su nueva prueba están pendientes de CI.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Fuente: `src/icc-profile.ts`; prueba: `test/icc-clut.test.js`.

## ICC CLUT: optimización de evaluación y CI verificado — 16/12/2026

- [x] Strides de celda precalculados en la construcción de CLUT; se reutilizan durante las evaluaciones.
- [x] Buffers de trabajo 4D reutilizables; se eliminan arrays temporales por evaluación 4D.
- [x] Interpolación tetraédrica sin closure por canal.
- [x] Regresión 4D con dos canales de salida, cuatro entradas, valores interiores y extremos.
- Fuente: `src/icc-profile.ts`; pruebas: `test/icc-clut.test.js`.
- CI #49834148326 (run 1567), SHA de workflow `c0233a24fd03d3119894a946796748a7e85a0a32`: 176/176 pruebas PASS en Node.js 18, 20, 22 y 24.
- veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: preflight estructural, qpdf y Kura 1.4.1 PASS; fixtures positivos con cero hallazgos y fixtures negativos rechazados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Commit de fuente: `c0233a24fd03d3119894a946796748a7e85a0a32`; commit de distribución ESM/CommonJS generado por CI: `466fa9d45b9a3a91dbb2bf798357a5460e0748da`.
- No se publica una cifra de aceleración: aún no se ha ejecutado un benchmark controlado de rendimiento.

## JPEG: límites de ejecución AC — 16/12/2026

- [x] El decodificador secuencial rechaza códigos ZRL que avanzan más allá del coeficiente 63.
- [x] El primer scan AC progresivo rechaza ZRL y ejecuciones que exceden la banda espectral declarada.
- [x] Regresión añadida con tabla Huffman válida y cuatro ZRL consecutivos que desbordan el bloque.
- Código: `src/jpeg.ts`; prueba: `test/smoke.test.js`.
- Commits: código `cf81450b4e9853516c8ac17b14a53074d4e3fe3d`; prueba `f5c3bbba2fbcf508f1fc4822dbd930d8de59fad9`.
- [x] CI #49832228925 (run 1561), SHA probado `f5c3bbba2fbcf508f1fc4822dbd930d8de59fad9`: 175/175 pruebas PASS en Node.js 18, 20, 22 y 24.
- [x] PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: qpdf, preflight estructural y Kura 1.4.1 PASS; Kura aceptó fixtures positivos con cero hallazgos y rechazó los negativos.
- [x] veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- El workflow actualizó la distribución ESM/CommonJS; HEAD posterior de la rama: `6ffb7659e3042984ca00d226e795ca14347b98c4`.

## JPEG: semántica de símbolos Huffman 8-bit — 16/12/2026

- [x] Categorías DC limitadas a 0–11.
- [x] Símbolos AC limitados a tamaños 0–10; tamaño cero solo admite EOB y ZRL.
- [x] Refinamiento AC progresivo exige símbolo de tamaño 1 para coeficiente nuevo.
- [x] Regresiones negativas añadidas.
- [x] CI del HEAD `e8282cae844fbb87dc8200e0da52cfe9632f11cb`: matriz Node.js 18/20/22/24 PASS; PDF/X estructural, Kura y veraPDF PASS (run #49924412724).

## CI verificado: JPEG/CMYK y PDF/A/PDF/X — 16/12/2026

- CI [#49830653299](https://github.com/CMarcos12/desarrollo2/actions/runs/49830653299), run 1556, SHA de ejecución `072ba85712dd7be576771d0a8b52c69dacfdae46`: 173/173 pruebas PASS en Node.js 18, 20, 22 y 24.
- veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: qpdf, preflight estructural y Kura 1.4.1 PASS; fixtures válidos aceptados y controles negativos rechazados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Esta ejecución incluye la validación DQT/DHT vacía, scans truncados, código Huffman inválido y la precedencia del error de ICC estricto sobre el decode JPEG.
- La corrección BMP BI_RGB/BI_BITFIELDS de la tanda siguiente aún requiere CI; no se marca probada por el run 1556.

## BMP: alpha explícito en bitfields — 16/12/2026

- [x] BI_RGB de 32 bits ignora el byte reservado; no inventa un canal alpha.
- [x] BI_BITFIELDS conserva alpha solo cuando existe máscara explícita.
- [x] Regresiones positivas y negativas añadidas.
- [ ] CI del HEAD actual pendiente.

## JPEG: rechazo de tablas DQT/DHT vacías — 16/12/2026

- [x] DQT vacío rechazado antes de iniciar la decodificación.
- [x] DHT vacío rechazado antes de iniciar la decodificación.
- [x] Regresiones negativas añadidas.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CMYK estricto: orden de validación de ICC en JPEG — 16/12/2026

- [x] La ausencia de ICC de origen se rechaza antes de decodificar un JPEG CMYK en modo estricto.
- [x] Se mantiene la ruta de compatibilidad no estricta y el aviso sobre el perfil de destino asumido.
- [x] La regresión de Huffman ausente ahora incluye DQT válido, aislando correctamente la condición DHT.
- [ ] CI del HEAD actualizado pendiente.

## CI: seguimiento de corrección DQT — 16/12/2026

- [x] Causa del TS1128 identificada en el bloque DQT y corregida en `src/jpeg.ts`.
- [x] Distribuciones ESM/CommonJS no tenían el error sintáctico; se mantienen sincronizadas con el parser reforzado.
- [ ] Nueva ejecución CI de la revisión corregida: pendiente. El run #49829561873 corresponde al commit anterior y falló en compilación para Node 18/20/22/24; no se reutiliza como validación.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## JPEG: integridad de entropía y dependencias de cuantización — 16/12/2026

- [x] Rechazo de scans truncados; no se sustituyen bits ausentes por ceros.
- [x] Rechazo de códigos Huffman no definidos.
- [x] Comprobación de tabla DQT requerida por cada componente antes del scan.
- [x] Fixture JPEG mínimo positivo y regresiones negativas de entropía truncada/código inválido.
- [ ] Build, pruebas y matriz CI pendientes para el HEAD actual.
- Archivos: `src/jpeg.ts`, `dist/jpeg.js`, `dist/cjs/jpeg.js`, `test/smoke.test.js`.

## JPEG: validación DQT, DRI y SOS — 16/12/2026

- [x] Validación de precisión/índice y límites de DQT; rechazo de cuantización cero.
- [x] Longitud fija DRI y validación de cardinalidad, unicidad, selectores y parámetros espectrales SOS.
- [x] Regresiones negativas para DQT/DRI/SOS malformados.
- [ ] Build, pruebas y matriz CI pendientes para este cambio; no se declara aprobado sin ejecución.
- Archivos: `src/jpeg.ts`, `dist/jpeg.js`, `dist/cjs/jpeg.js`, `test/smoke.test.js`.

## JPEG: código Huffman de relleno — 16/12/2026

- [x] Rechazo de tablas completas que consumen el código reservado de bits todos a uno.
- [x] Regresión para ausencia de tablas requeridas en el scan.
- [ ] CI de la revisión actual pendiente.

## JPEG: validación estricta de tablas Huffman — 16/12/2026

- [x] Validación del selector DHT (clase DC/AC e índice), recuentos y longitud de símbolos dentro del segmento.
- [x] Rechazo de árboles Huffman canónicos sobreasignados y tablas truncadas.
- [x] Regresiones negativas para DHT sobreasignado, truncado e identificador inválido.
- [ ] CI pendiente para el HEAD actualizado; no se marca probado hasta completar Node.js 18/20/22/24 y los preflight aplicables.
- Archivos: `src/jpeg.ts`, `dist/jpeg.js`, `dist/cjs/jpeg.js`, `test/smoke.test.js`.

## ICC: bloques de curvas A/B/M compartidos según ICC.1 — 16/12/2026

- El parser de mAB/mBA ahora registra cada elemento de curva por separado y permite que A, B y M reutilicen exactamente el mismo bloque codificado, incluso cuando solo comparten algunas curvas.
- Se mantiene el rechazo de solapamientos parciales, así como de alias entre curvas y matriz/CLUT. La regla sigue el permiso explícito de ICC.1 para compartir elementos de curva.
- Regresión positiva para conjuntos A/B/M con rango compartido y negativa para matriz superpuesta.
- Sincronizados `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`; pruebas en `test/smoke.test.js`.
- La validación CI de esta última revisión sigue pendiente; no se reutiliza el PASS de una revisión anterior como evidencia para este cambio.

---

## ICC: soporte para bloques de curvas mAB/mBA compartidos — 16/12/2026

- Corregido un falso rechazo del parser: ICC.1 permite que los bloques de curvas A, B y M compartan exactamente el mismo rango codificado. El parser ahora acepta ese caso sin relajar el rechazo de solapamientos parciales ni de solapamientos con matriz/CLUT.
- Añadida regresión positiva para B/M compartiendo bloque y negativa para rangos parcialmente solapados.
- Código sincronizado en `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`; prueba en `test/smoke.test.js`.
- CI para esta tanda: pendiente de ejecución/resultado. No se declara validación normativa a partir de esta corrección aislada.

---

## JPEG: validación estricta de Adobe APP14 — 16/12/2026

- `jpegInfo()` ahora rechaza segmentos Adobe APP14 con longitud distinta de 14 bytes y marcadores Adobe APP14 duplicados. Evita interpretar el espacio de color con metadatos incompletos o contradictorios.
- Se añadieron regresiones para APP14 truncado y duplicado, manteniendo la cobertura de compatibilidad por número de componentes y orden de marcadores.
- Código: `src/jpeg.ts`; pruebas: `test/smoke.test.js`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Esta corrección no sustituye pruebas con corpus JPEG de producción ni certifica por sí sola todos los perfiles PDF.

---

## ICC: validación de bits reservados de cabecera — 16/12/2026

- El parser ICC v2/v4 valida el campo de indicadores de cabecera (offset 44): solo admite los bits definidos de perfil incrustado e independiente; rechaza los bits reservados 2–31 antes de procesar la tabla de etiquetas.
- Pruebas positivas para las cuatro combinaciones válidas (0–3) y negativas para bits reservados bajos, altos y todos activados.
- Sincronizados `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`; pruebas en `test/icc-pdfx-class.test.js`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La comprobación valida el campo de flags de cabecera; no certifica por sí sola la conformidad completa de un perfil ICC ni la calidad colorimétrica.

---

## Verificación de muestras CMYK reales y cierre CI de JPEG — 16/12/2026

- Nueva prueba inspecciona el stream de imagen del PDF, descomprime sus muestras y compara los cuatro canales CMYK emitidos con el resultado de `ColorTransform` RGB→ICC CMYK. Comprueba valores de objeto, no solo la etiqueta ICCBased.
- La prueba de raster CMYK y las regresiones de identificadores SOF duplicados y Adobe APP14 (incluido APP14 posterior a SOF) se ejecutaron en Node.js 18/20/22/24: 164 pruebas aprobadas y cero fallos por versión.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La prueba demuestra la conversión efectiva para el fixture de imagen utilizado; no constituye por sí sola una validación colorimétrica universal ni certificación de todos los perfiles ICC.

---

## JPEG: validación Adobe APP14 independiente del orden de marcadores — 16/12/2026

- La compatibilidad de la transformación Adobe APP14 se comprueba después de recorrer todos los marcadores previos al primer SOS, por lo que también se valida si APP14 aparece después del SOF.
- Regresión añadida que reordena APP14 detrás de SOF y comprueba el rechazo del perfil YCCK/RGB incompatible.
- Fuente y distribuciones ESM/CommonJS sincronizadas en `src/jpeg.ts`, `dist/jpeg.js` y `dist/cjs/jpeg.js`; regresión en `test/smoke.test.js`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## JPEG: validación de identidad de componentes y Adobe APP14 — 16/12/2026

- `jpegInfo()` rechaza identificadores de componente SOF duplicados antes de que el decodificador asocie los componentes a los scans.
- Se valida el campo de transformación Adobe APP14: solo se admiten valores definidos y combinaciones compatibles con 1, 3 o 4 componentes (RGB/YCbCr y CMYK/YCCK).
- Regresiones negativas para IDs duplicados, APP14 con transformaciones incompatibles y códigos de transformación fuera de rango; se conservan casos positivos RGB/YCbCr y CMYK/YCCK.
- Fuente y distribuciones ESM/CommonJS sincronizadas en `src/jpeg.ts`, `dist/jpeg.js` y `dist/cjs/jpeg.js`; pruebas en `test/smoke.test.js`.
- La tanda anterior (HEAD `c185c91b80961a039c0653e19cb1c02f2503d474`) pasó Node.js 18/20/22/24 (162 pruebas por versión), veraPDF PDF/A-1b/2b/3b, preflight PDF/X y Kura: run [#49806539300](https://github.com/CMarcos12/desarrollo2/actions/runs/49806539300).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## JPEG: rechazo temprano de cabeceras con componentes/muestreo no admitidos — 16/12/2026

- `jpegInfo()` ahora rechaza recuentos de componentes distintos de 1, 3 o 4 antes de que `decodeJpeg()` reserve los planos de coeficientes.
- Se valida además el límite JPEG de 10 bloques de datos por MCU; las cabeceras con factores de muestreo abusivos se rechazan antes de las asignaciones grandes.
- Regresiones para 2, 5, 16 y 255 componentes, y para una MCU con 64 bloques solicitados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Distribución ESM/CommonJS actualizada en `fc2a6a80c288f2feeadc0054cc6a32eda2eb1d19`.

---

## CMYK: informar el fallback de grises RGB — 16/12/2026

- Corregido un caso en `PdfDocument.cmykOf()`: los colores RGB neutros que usaban la optimización directa a tinta K no activaban el indicador de conversión aproximada cuando la gestión ICC estaba desactivada o no disponible.
- El preflight ahora informa también ese camino sin gestión ICC; los valores K generados se mantienen sin cambios.
- Regresión añadida para un vector neutro `#808080` con perfil de destino presente y `colorManagement: false`, además del caso cromático existente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

---

## Validación CI de la protección ICC completada — 2026-12-16

- [x] Node.js 18/20/22/24: build y 161 pruebas aprobadas en cada versión.
- [x] Curva ICC de 1.000.001 muestras completamente codificadas rechazada por el límite de seguridad.
- [x] veraPDF PDF/A-1b/2b/3b: PASS.
- [x] PDF/X-1a/X-3/X-4: qpdf, preflight estructural y Kura 1.4.1 PASS; positivos aceptados con cero hallazgos y negativos rechazados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Run [#49799689765](https://github.com/CMarcos12/desarrollo2/actions/runs/49799689765); artefactos [PDF/X](https://github.com/CMarcos12/desarrollo2/actions/runs/49799689765/artifacts/16999941867) y [PDF/A](https://github.com/CMarcos12/desarrollo2/actions/runs/49799689765/artifacts/17000551374).

---

## Tanda ICC: límite de memoria en curvas muestreadas — 2026-12-16

- [x] Añadido límite de 1.000.000 muestras antes de reservar memoria Float64 para curvas ICC `curv`.
- [x] Prueba de perfil con 1.000.001 muestras completamente codificadas, además del contador hostil truncado.
- [x] Código sincronizado en ESM y CommonJS.
- [ ] CI pendiente para esta revisión.
- Commits: fuente `5a07cee04c18e5a44e14b6443b615706a3e69dd3`; test `fba66e49398ab6ca21b22c7c46aa83d8ad92ede9`; ESM `453954c920089342bea880c427c09e4d91fe803c`; CJS `06d8376982f2f3efadb64f56b9d8e7ea2415afc9`; CHANGELOG `d20c5aed482cf7539c8ca03596db5ad5c9348f7f`.

---

## Validación CI completada — 2026-12-16

- [x] Node.js 18/20/22/24: build, type tests y suite JavaScript PASS.
- [x] PDF/X-1a/X-3/X-4: qpdf, preflight estructural y Kura 1.4.1 PASS; positivos con cero hallazgos y negativos rechazados.
- [x] PDF/A-1b/2b/3b: veraPDF PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Run [#49798351660](https://github.com/CMarcos12/desarrollo2/actions/runs/49798351660); matriz 4/4 y preflights públicos 3/3 aprobados.
- Artefactos: [PDF/X + Kura](https://github.com/CMarcos12/desarrollo2/actions/runs/49798351660/artifacts/16997439999); [PDF/A veraPDF](https://github.com/CMarcos12/desarrollo2/actions/runs/49798351660/artifacts/16999811617).

---

## Correcciones de regresiones detectadas por CI — 2026-12-16

- [x] CLUT: comparación de muestras Float32 ahora usa `Math.fround()` en lugar de igualdad contra fracciones Float64 ideales.
- [x] PDF writer: la prueba de cabecera compara el número real de bytes del token esperado, incluido LF.
- [ ] Reejecutar y aprobar matriz Node.js 18/20/22/24 y preflight estructural/veraPDF.
- La ejecución #49798189768 detectó ambos fallos en Node 24; las correcciones se publicaron en `c5223671b195a42940bdea77d331685feab60fc6`. CHANGELOG `d72b16289e68f32d30050c0263f83d25620c0ced`.

---

## Tanda ICC: opciones de ColorTransform inmutables — 2026-12-16

- [x] `ColorTransform` conserva una copia congelada de `intent` y `blackPointCompensation` para que las mutaciones externas no alteren transformaciones preparadas.
- [x] Regresión añadida en `test/smoke.test.js`.
- [x] Distribución ESM/CommonJS sincronizada en `dist/icc-profile.js` y `dist/cjs/icc-profile.js`.
- [ ] Build y pruebas automáticas CI pendientes de resultado verificable.
- Commits: código `aa2995965638ac724589674d6feed464709d400a`; prueba `6aa255272b54fa6bbcce6c3369cd29fa48b8ff81`; ESM `2e199d3cfe9de1fec280a12874fbd4733c9792f6`; CommonJS `bc7bf8f84df5282ef94b02bb0fab6a12b6e9a64d`; CHANGELOG `467f2bed537621b431fb8282c031ae4c1ec4f63e`.

---

## Tanda en curso: serialización de cadenas PDF ASCII — 2026-12-16
- Corrección de distribución: se sustituyó la primera edición manual por el bloque exacto de `src/pdf.ts` adaptado a JavaScript; verificación textual posterior confirmó coincidencia exacta de ESM y CommonJS con la fuente. Commits finales `70f8de8a0ec7d2f61357872b0ba061aeb250698d` / `084a988613cf6751b704233e7b5e8c6df71b2c37`; nota `b6d494695bff2e3476f1197bf088dd58444bde02`. Pendiente regeneración con TypeScript y CI real.
- Distribución sincronizada: `dist/pdf.js` (`85d4a06b59992ea952aa4d44bece2e359f41338f`) y `dist/cjs/pdf.js` (`137d83758d9c7457273c03c723eeb9e8cfc1f022`) ya incluyen la misma validación de cadenas PDF que `src/pdf.ts`. CHANGELOG `8c13df4659c0e83898f893e24db72c082985d2e6`. Pendiente comprobar que la compilación TypeScript regenera exactamente estos archivos.

- [x] Corregida la clase ASCII imprimible de `pdfText()` y el escapado de `(`, `)` y `\\`.
- [x] Se mantienen los controles UTF-16: BMP, pares sustitutos válidos y rechazo de sustitutos aislados.
- [x] Regresiones para ASCII, barra inversa, cadena vacía, tabulador y Unicode.
- [ ] CI completa y matriz Node.js 18/20/22/24 pendientes de confirmación para esta tanda.
- Commits: implementación `71afb01226886dde4e881ac6281d6bcd96ca34cb`; pruebas `bd604a5597412e32f5f0bde61761b56094168f97` y `d02f90cf54b052880b85f122463e3e513a8cb208`; CHANGELOG `5b78d6a07a53c4d26bed511eef988fc06f14a5a9`.

---

## Tanda en curso: Unicode del PDF estándar — 2026-12-16
- Corregido el límite de sustituto alto al final de la cadena (donde `charCodeAt()` devuelve `NaN`): `508e473c57ea6180f6cc0966988f330df2176de5`; CHANGELOG `b6eb9547a523744e0948bed9c69c3ac7abe861b3`. La regresión de sustituto aislado cubre este caso; CI pendiente.
- Corrección de fixtures: las entradas negativas contienen ahora sustitutos aislados reales, no texto escapado literal. Commit `f5bf363a9cd4df12a686abc08621331f83ed88cf`; nota CHANGELOG `05c6fdfad8048b2dcd9bd05983e14bc551204d23`. CI pendiente.

- [x] `pdfText()` rechaza sustitutos UTF-16 aislados y entradas no string; conserva ASCII, BMP y pares sustitutos válidos.
- [x] Regresiones agregadas en `test/smoke.test.js`.
- [ ] CI: compilación, suite Node.js 18/20/22/24 y preflight de formatos.
- Commits: código `5568f01ae0adb0a67de8963807f575e7f4a4b5cf`; pruebas `5388484a7b7d90a28edd54d12324efe879a04e59`; CHANGELOG `0870a07385087b187430dc1245950af9facbb358`.

---

## Tanda en curso: integridad de datos ICC/CLUT — 2026-12-16
- Ajuste de compatibilidad de tipos en interpolación tetraédrica para consumir `readonly grid`: `fcba220df2de971e6cc27220d02a73559771d0dc` (CHANGELOG `0c584961523335d64dbac47b1e079c740693a429`). La compilación sigue pendiente de CI.

- [x] Implementación: muestras CLUT privadas, getter `data` defensivo y rejilla inmutable.
- [x] Regresiones: snapshot del constructor, mutación del getter y congelación de la rejilla.
- [ ] Validación: build TypeScript, suite completa Node.js 18/20/22/24, qpdf/Kura/veraPDF donde corresponda.
- Commits: `75ec72486a36c35ac641be361a46cb4d63a75ef0` (código), `17e9826df21f1357461cec967ec381ace2f5089b` (pruebas), `8748b010a6f52313faf70537342e2884ce26523c` (CHANGELOG).

---

## Tanda en curso: validación de versión del escritor PDF — 2026-12-16

- `PdfWriter.build()` valida el token de versión antes de generar la cabecera: admite `1.0`–`1.7` y `2.0`; rechaza valores de tipo incorrecto, versiones fuera de rango y CR/LF.
- Regresiones positivas y negativas agregadas en `test/smoke.test.js`.
- Commits: código `088338930197cfaf21e69bdfbed94d88468ffc68`; pruebas `752e0a65e3943e90e2ae575287a4fffeb507b233` (incluye la corrección de escapes de los fixtures); CHANGELOG `becf675a7079574dafea873f9028369a7343f54a`.
- Estado: implementado; CI completa todavía no observada para este HEAD. Mantener como pendiente hasta que Node.js 18/20/22/24 y los preflight terminen.

---

## Identidad de perfiles RGB y verificación integral — 2026-12-16

- La detección de sRGB ya no confía en el texto descriptivo del perfil ICC. Solo considera idéntico al sRGB canónico un perfil cuyos bytes coinciden exactamente con el generado por la biblioteca. Perfiles no sRGB con descripción engañosa se transforman correctamente.
- Se añadió una regresión que altera la matriz rXYZ de un perfil sRGB generado, conserva la descripción sRGB y verifica que la imagen sí pasa por conversión ICC.
- Se mantienen las protecciones anteriores: buffers ICC aislados, estructuras spot/DeviceN inmutables, arrays RGB no aliasados, nombres DeviceN dispersos rechazados y diccionarios XML sin prototipo.
- GitHub Actions [#49795073698](https://github.com/CMarcos12/desarrollo2/actions/runs/49795073698), fuente bee9f66938000b91581af28d206dd354a82c7de9: 158/158 pruebas en Node.js 18/20/22/24; preflight estructural PDF/X, qpdf y Kura 1.4.1 PASS; veraPDF PASS para PDF/A-1b/2b/3b.
- Distribución ESM/CommonJS actualizada en e8f72347b22413a7a106d4c556c400e2f2b91375.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Integridad de color, XML y conformidad PDF — 2026-12-16

- TtfFont encapsula los bytes y el directorio SFNT; data, table() y tables devuelven copias, incluidos registros de offsets.
- PdfDocument copia los perfiles ICC CMYK/RGB de colorManagement antes de analizarlos y construir transformaciones.
- spotColor() congela el objeto y su alternativo CMYK; deviceNColor() congela nombres, alternativos, tintas y el objeto. Los argumentos se copian, los arrays dispersos de nombres se rechazan y toRgb() devuelve una tupla RGB nueva.
- parseXml() usa diccionarios de atributos sin prototipo para evitar colisiones y asignaciones especiales de propiedades como __proto__.
- Pruebas nuevas cubren mutación de buffers y estructuras de color, alias RGB, nombres DeviceN dispersos y atributos XML con nombres de propiedades heredadas.
- GitHub Actions [#49794427810](https://github.com/CMarcos12/desarrollo2/actions/runs/49794427810), fuente 0a1c28c4dee22ca6ae80fbcfc2a80156d57fc2f1: 157/157 pruebas en Node.js 18/20/22/24; preflight estructural PDF/X, qpdf y Kura 1.4.1 PASS; veraPDF PASS para PDF/A-1b/2b/3b.
- Distribución ESM/CommonJS actualizada en 73e75d909c6a9f649f338ef18d0d487d0b3392fa.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Aislamiento de API de fuentes y perfiles ICC — 2026-12-16

- TtfFont conserva los bytes originales en un buffer privado. El getter público data devuelve una copia, table() devuelve una copia de la tabla solicitada y el getter tables entrega un Map nuevo con registros clonados. Los cambios externos no pueden corromper lecturas diferidas, métricas ni la incrustación/subconjuntos.
- PdfDocument.setupColorManagement() copia cmykProfile y rgbProfile antes de analizarlos y construir las transformaciones, de modo que la API no depende de buffers mutables del llamador.
- Pruebas de regresión ampliadas para mutaciones del buffer fuente, los buffers expuestos por data/table(), el Map y los registros de tablas, además de los perfiles ICC de runtime.
- GitHub Actions [#49792695078](https://github.com/CMarcos12/desarrollo2/actions/runs/49792695078), HEAD de código fuente 32dd9c68606cfb443e6b8dce795f63da3e675b04: 155 pruebas aprobadas en Node.js 18/20/22/24; preflight PDF/X estructural, qpdf y Kura 1.4.1 PASS; veraPDF PASS para PDF/A-1b/2b/3b.
- Distribución ESM/CommonJS generada en 6417b0533213f9d3e1e4c085fbd0b24e0717a865.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Integridad de buffers de entrada y verificación integral — 2026-12-16

- PdfWriter.set() conserva una copia de los Buffer recibidos; la modificación posterior del buffer del llamador no altera los objetos PDF ya registrados.
- ZipReader crea una copia privada del archivo ZIP al construir el lector; las cabeceras y los datos comprimidos validados no pueden cambiar por mutaciones externas.
- TtfFont conserva una copia privada del archivo TrueType para lecturas diferidas y posterior incrustación.
- PdfDocument conserva una copia del ICC CMYK de salida y utiliza esa misma copia tanto para las transformaciones como para el OutputIntent PDF/X. Esto evita que el perfil incrustado diverja del perfil con el que se generaron los colores.
- Implementaciones: PdfWriter 165b2eea1ce24b6e2623c714e0b9107182d2f128; ZipReader fc8587c3a65c0691ca2c6e2c65590cf5cfc8052b; perfil ICC de salida f463ff902113b717bbe741ae2f40d1125aef3b82; TtfFont e05276461627e5bafd42e1523b1cdc0379f7c6bf.
- Pruebas de regresión añadidas para las cuatro protecciones; la suite total es de 154 pruebas.
- GitHub Actions [#49791360339](https://github.com/CMarcos12/desarrollo2/actions/runs/49791360339): Node.js 18/20/22/24, 154/154 PASS por entorno; preflight estructural PDF/X, qpdf, Kura 1.4.1 y veraPDF PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Corrección del escritor PDF y verificación integral — 2026-12-16

- Se corrigió PdfWriter.build(): ahora valida que /Root y /Info apunten a objetos reservados y definidos, y que /ID sea un Buffer de exactamente 16 bytes. La validación de índices y tipos de cuerpo de PdfWriter.set() se conserva.
- Causa del fallo anterior: las comprobaciones se habían añadido solo a la distribución generada; npm test recompilaba desde TypeScript y reemplazaba esa versión con el código fuente antiguo. La validación se incorporó a src/pdf.ts y se sincronizó ESM/CommonJS.
- Código fuente: 7e2e8b1e4781008a4abcad5c03015dab1d39b336; distribución sincronizada por CI: 361f6322874d27e061950950fc2a4b079a19821b.
- GitHub Actions [#49789644327](https://github.com/CMarcos12/desarrollo2/actions/runs/49789644327), con checkout del HEAD 361f6322874d27e061950950fc2a4b079a19821b: Node.js 18/20/22/24 aprobaron 151/151 pruebas por entorno; preflight estructural PDF/X, qpdf y Kura 1.4.1 aprobaron; veraPDF aprobó PDF/A-1b/2b/3b.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- PR #5 continúa abierto y sin fusionar.

## Verificación integral CI — 2026-12-16

- HEAD verificado: `81e0704f6957e0a5d9c2cdcc7d482a0078e9ffff`; ejecución GitHub Actions `49785771282`.
- Node.js 18, 20, 22 y 24: 148/148 pruebas aprobadas en cada entorno (592 ejecuciones aprobadas, cero fallos).
- PDF/A-1b, PDF/A-2b y PDF/A-3b: job de veraPDF completado correctamente.
- PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: qpdf, preflight estructural y contraste Kura completados correctamente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Artefactos de CI: `pdfa-verapdf-fixtures` y `pdfx-structural-fixtures`.
- La corrección PNG tRNS y la normalización XMP UTC están incluidas en esta punta y pasaron la matriz automatizada.

## PNG: validación del rango de transparencia tRNS — 2026-12-16

- Se rechazan claves de transparencia grayscale/RGB cuyos valores de 16 bits exceden la profundidad declarada en IHDR. Para profundidades inferiores a 16 bits, esos valores son imposibles y no deben aceptarse como claves que nunca coincidirán con un píxel.
- Se añadieron regresiones para muestras fuera de rango en 1 y 8 bits, RGB de 8 bits y un caso válido de 8 bits.
- Código: `8b5cecde429d06d2bae4a2ca306a15e9f4a6397c`; pruebas: `b51f1d371e0f78375e6b26ce6f6611206c43c853` (incluye profundidades de 1, 2, 4 y 8 bits).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Corrección de fecha XMP UTC — 2026-12-16

- El serializador XMP elimina los milisegundos de `toISOString()` y conserva el sufijo UTC canónico `Z`; Info PDF mantiene su representación `+00'00'`.
- Causa: CI #49783846367 falló en Node.js 18/20/22/24 por una única aserción (146/147 pruebas por entorno), que esperaba `Z` mientras XMP emitía `+00:00`.
- Código publicado en `a1160bff11d53b0d0599aada31b3c3eca666d570`.
- Estado: corrección implementada y validada en CI #49785771282 (148/148 pruebas en cada versión Node.js).

## Metadatos PDF: fecha de creación inmutable — 2026-12-16

- `PdfDocument` copia la fecha recibida en `DocumentOptions.date` en vez de conservar el objeto `Date` mutable del llamador.
- La serialización mantiene coherentes las fechas de XMP, Info y los archivos asociados aunque el código consumidor modifique posteriormente la fecha original.
- Se añadió una regresión PDF/A-2 que modifica el objeto `Date` después de construir el documento y comprueba que CreationDate y XMP conservan el instante inicial.
- Implementación: `6100bdfdba2aaf145925fcac3e60682ee87d6216`; prueba: `50fe332fbb414d73f6e94d6b4d8c2b42915d4630`.
- CI pendiente para el nuevo HEAD.

## ICC: aislamiento del perfil frente a mutaciones externas — 2026-12-16

- `IccProfile` conserva una copia privada de los bytes recibidos al analizar un perfil y expone `buf` mediante un getter que devuelve otra copia defensiva. Ni la mutación del `Buffer` original ni la del valor devuelto por el getter puede alterar las tablas LUT que se decodifican de forma diferida.
- Se añadió una regresión que modifica todo el buffer de entrada tras crear el objeto y confirma que el preflight del perfil de salida y la transformación siguen funcionando.
- Implementación inicial: `b979e06aa82d0d3a4f37bee110656997ed4d642b`; encapsulación y getter defensivo: `5596e205004976a321f31f4d64928e9853b4d64e`; prueba: `c0e1a804a5610ed7a2f5285e2d3ffb0238297ea0`.
- La CI debe verificarse sobre el nuevo HEAD antes de considerar aprobada esta corrección.

## Curvas paramétricas ICC: continuidad en el umbral — 16/12/2026
- Las funciones ICC paramétricas de tipo 3/4 comprueban ahora la continuidad monótona en el cambio entre rama lineal y rama de potencia; se rechazan saltos descendentes aunque el muestreo uniforme no los detecte.
- Se añadieron casos negativos para ambos tipos con un umbral entre puntos de muestreo.
- Commits: implementación `83bb967fd6e26603098c4c58b4a6c2ad2088da42`; pruebas `63aa3e6a52cd2d123ba930d66db233a85e2aa3b4`.
- La ejecución #1352 validó el HEAD anterior. La CI del nuevo HEAD debe ejecutarse antes de considerar esta mejora aprobada.

## Validación de curvas LUT ICC mft — 16/12/2026
- Se incorporó lectura validada de las tablas de entrada/salida de `mft1` y `mft2`: comprueba límites, tamaño y monotonicidad de todas las muestras codificadas.
- Pruebas negativas alteran muestras internas de las curvas de entrada y salida de A2B0 para confirmar que los perfiles decrecientes se rechazan.
- Código: `6a84255622177f713cb09ad6e480e29b05e1fd44`; pruebas: `44e81ae982e8c33e9f3c3ca6ab56befbefce85ce`. CI pendiente para el HEAD resultante.

## Interpolación CLUT ICC reentrante — 16/12/2026
- La interpolación tetraédrica 4D ya no sustituye temporalmente `this.grid`; recibe las dimensiones de las tres últimas coordenadas como argumento explícito.
- El constructor rechaza rejillas dispersas y copia los datos antes de validarlos, evitando huecos ignorados por `some/reduce` y reduciendo el riesgo de mutaciones externas durante la validación.
- Pruebas nuevas: grid disperso inválido y evaluación 4D repetida con verificación de que la rejilla permanece intacta.
- Código: `2a49ccd379aa2124d680d16b9a85bf716e28e8b6`; pruebas: `acac49665b5e11f2de02fcc049755746e1deab91`. CI pendiente para el HEAD resultante.

## Aislamiento y validación de buffers CLUT ICC — 16/12/2026
- La evaluación exige longitud exacta y componentes finitos de entrada, además de un Float64Array de salida con capacidad suficiente; valida todo antes de escribir resultados.
- Pruebas negativas confirman que entradas truncadas, excesivas o no finitas y salidas insuficientes se rechazan sin alterar el buffer de salida.
- `Clut` ya no conserva referencias a los arrays mutables recibidos por el constructor: copia el grid y el Float32Array tras validar dimensiones, longitud y rango.
- Prueba de regresión: modifica los buffers originales después de construir el CLUT y verifica que los datos y la interpolación no cambian.
- Commit de implementación: `eb8134f3ea9bdd4310d82dd5570a72dde5ce3696`; prueba: `580b35551dad1dddb227fc315d04279487a4851d`.
- CI de esta revisión pendiente de ejecución/verificación. No se afirma aún que el cambio esté validado por la matriz.

## Bordes de cuadrícula DOCX con celdas omitidas — 14/12/2026
- Las celdas omitidas por `w:gridBefore` y `w:gridAfter` conservan los segmentos de bordes exteriores y horizontales.
- Regresión con una celda central y huecos a ambos lados: verifica los bordes izquierdo/derecho y los segmentos superior/inferior.
- GitHub Actions #49389552668: 58/58 pruebas aprobadas en Node.js 18, 20, 22 y 24; veraPDF aprobó PDF/A-1b/2b/3b y qpdf validó sintácticamente los fixtures PDF/X.

## Filas DOCX `w:cantSplit` que superan una página — 14/12/2026
- `w:cantSplit` mantiene la fila indivisible cuando cabe completa en una página nueva.
- Si la fila supera el área imprimible completa, el conversor permite fragmentarla entre bloques de celda para evitar desbordamiento; los objetos atómicos y las combinaciones verticales siguen sujetos a sus límites.
- Regresión con 24 párrafos en una sola fila: conserva los 24 identificadores y los distribuye en más de una página.
- GitHub Actions #49387318883: 57/57 pruebas correctas en Node.js 18, 20, 22 y 24; veraPDF aprobó los fixtures PDF/A-1b/2b/3b y qpdf --check aprobó los fixtures PDF/X.

## Límites de análisis XML OOXML
- Todas las partes XML cargadas desde DOCX pasan por un parser con profundidad máxima de 128, 500.000 elementos y 64 MiB de entrada por parte.
- Se aplica de forma uniforme a contenido principal, estilos, tema, numeración, relaciones, configuración, metadatos y encabezados/pies.
- Prueba sintética añadida para anidamiento excesivo y documento mínimo válido. CI de esta revisión pendiente.

## Geometría segura de tablas DOCX
- `w:gridSpan` se valida como entero decimal seguro entre 1 y 1000 antes de incorporarlo al modelo de tabla.
- Valores inválidos se degradan a una columna y generan una advertencia visible en el modelo; los valores válidos se conservan.
- Se añadieron pruebas sintéticas para cero, negativos, decimales, desbordamiento y una extensión válida de dos columnas. La CI de esta punta debe ejecutarse antes de considerar la regresión validada.

# Estado del proyecto MiConversorPDF

## Estado general
Desarrollo activo. La biblioteca compila y la suite automatizada pasa en Node.js 18, 20, 22 y 24. No declarar el proyecto listo para producción ni la conformidad normativa de PDF/A o PDF/X sin validadores externos.

## Límites ZIP y seguridad OPC
- El constructor valida todos los registros locales, no solo los que se leen después; contrasta metadatos y descriptores, y rechaza solapamientos. CI #49343052155 pasó en Node.js 18/20/22/24 con 21 pruebas por entorno.
- La primera matriz de la validación detectó y permitió corregir un escape excesivo en los patrones de control/separadores; nueva CI pendiente.
- Nombres ZIP validados para impedir rutas absolutas, traversal y UTF-8 malformado.
- Límites configurables: 256 MiB por entrada, 512 MiB descomprimidos acumulados y 100.000 entradas por defecto.
- Destinos de relaciones DOCX normalizados dentro del paquete; se bloquean traversal codificado, esquemas URI, TargetMode inválido e Id duplicados.
- Regresiones para rutas inseguras, UTF-8, límites y relaciones OOXML. CI #49342663679 pasó en Node.js 18/20/22/24 con 20 pruebas por entorno.

## Formatos PDF/A y PDF/X
- Se amplía CI con FOGRA39 CMYK real: parsing de LUT A2B/B2A, conversión de color y generación de PDF/X-1a/3/4 con ICC incrustado y texto Unicode.
- CI #49347004417 pasó el parseo/conversión del perfil FOGRA39 y qpdf --check para PDF/X-1a/3/4. La certificación normativa externa PDF/X sigue pendiente.
- CI #49345778457 pasó veraPDF para PDF/A-1b, PDF/A-2b y PDF/A-3b con texto Unicode español/griego y DejaVu Sans TrueType incrustada; los tres fixtures quedaron archivados.
- PDF/X conserva pruebas estructurales; falta integrar un validador normativo externo.
- Regresiones estructurales para PDF/A-1b/2b/3b y PDF/X-1a/3/4: cabecera, OutputIntent, ICC, XMP y conformance identifiers. CI #49344844261 pasó con 26 pruebas por entorno.
- La validación externa normativa con veraPDF sigue pendiente; las pruebas actuales verifican estructura, no certifican conformidad.

## Validación de opciones PDF
- Dimensiones, márgenes, sangrado, orientación y fecha se validan antes de generar el PDF; las columnas deben dejar un ancho imprimible positivo.
- Los perfiles ICC de origen y destino se comprueban como RGB y CMYK respectivamente.
- Regresiones de opciones inválidas verificadas en CI #49344527941; 24 pruebas por entorno.

## Validación ICC
- Curvas, tablas LUT y CLUT acotadas por tamaño de tag; canales, rejillas, offsets y memoria máxima comprobados antes de reservar arrays. CI #49346255493 pasó con 27 pruebas por entorno.
- Tamaño declarado, PCS, tabla y rangos de etiquetas validados antes de procesar perfiles; etiquetas duplicadas y curvas truncadas se rechazan sin reservar memoria basada en tamaños no verificados.
- CI #49344099064 pasó en Node.js 18/20/22/24 con 23 pruebas por entorno.

## Validación numérica OOXML
- Medidas y contadores se analizan como enteros decimales seguros; geometría infinita, exponentes, hexadecimales y separaciones negativas se rechazan con valores predeterminados y advertencias.
- Regresión de geometría no finita y columnas malformadas verificada en CI #49343537485; 22 pruebas por entorno.

## Parser XML/OOXML
- El parser valida estructura, nombres, atributos, entidades y caracteres XML 1.0; rechaza DOCTYPE y declaraciones de marcado no admitidas.
- Límites predeterminados: 256 niveles, 1.000.000 elementos y 64 MiB de texto XML; se pueden configurar por llamada.
- Regresiones XML para truncamiento, cierres cruzados, entidades inválidas, Unicode y agotamiento de recursos. CI #49341597595 pasó en Node.js 18/20/22/24 con 18 pruebas por entorno.

## Verificación del contenedor ZIP/DOCX
- EOCD: se seleccionan candidatos cuyo comentario termina exactamente al final del archivo y cuyo directorio central termina en el EOCD, evitando firmas EOCD falsas dentro del comentario.
- Directorio central: límites, número de entradas, ZIP64, multidisco, cifrado y nombres duplicados.
- Cabeceras locales: nombre, método, flags, CRC y tamaños contrastados con el directorio central; admite los campos diferidos del bit de descriptor de datos.
- Contenido: tamaños descomprimidos y CRC-32 verificados; expansión DEFLATE limitada al tamaño declarado.
- Límites actuales: entradas individuales de hasta 512 MiB; ZIP64 y multidisco no soportados.

## Pruebas automatizadas verificadas
- GitHub Actions #49338623944: build y suite npm correctos en Node.js 18, 20, 22 y 24.
- GitHub Actions #49339961940: 15 pruebas en cada entorno (60 ejecuciones), incluyendo CRC igual a la firma opcional del descriptor ZIP.
- Casos ZIP: almacenamiento simple, DEFLATE con y sin descriptor de datos, descriptor sin firma con CRC igual a 0x08074b50, flags reservados, opciones DEFLATE incompatibles, métodos desconocidos, CRC alterado, firma EOCD falsa en comentario, metadatos locales inconsistentes, truncamiento, offsets inválidos, multidisco y contenedor no ZIP. CI #49341220179 pasó con 17 pruebas y contratos TypeScript en Node.js 18/20/22/24.
- API pública y generación de PDF mínimo.
- DOCX mínimo OOXML con preservación de texto Unicode (incluye acentos y caracteres CJK).
- Esta suite es de humo/regresión: no representa cobertura completa de OOXML, pruebas de carga ni validación PDF/A/PDF/X.
- La auditoría npm de la tanda anterior informó 0 vulnerabilidades en las 4 dependencias auditadas; la ejecución #49338623944 volvió a informar 0 vulnerabilidades.

## Limitaciones conocidas que siguen abiertas
1. Faltan fixtures DOCX reales exportados por distintas versiones de Microsoft Word y LibreOffice.
2. Las filas de tabla no se parten entre páginas; las columnas no se equilibran en secciones continuas.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
4. Hay casos PDF/A con glifos ausentes que deben resolverse antes de afirmar conformidad.
5. No se incluye un perfil ICC CMYK; para CMYK/PDF/X el usuario debe proporcionar uno.
6. La distribución CommonJS, sus declaraciones, la resolución por nombre de paquete y los contratos TypeScript ESM/CommonJS pasan la matriz Node.js 18/20/22/24.
7. El README general necesita revisión de coherencia y ejemplos reproducibles.
8. Faltan pruebas de estrés, memoria y rendimiento.

## Siguiente orden de trabajo
1. Ampliar fixtures DOCX (relaciones, estilos, imágenes, tablas, secciones y encabezados/pies).
2. Ampliar la división de filas para cortar párrafos largos entre líneas y mantener celdas combinadas verticales entre páginas.
3. Resolver empaquetado CommonJS y tipos públicos.
4. Ejecutar validadores externos PDF/A y PDF/X; documentar resultados por fixture.
5. Estrés, memoria, rendimiento, documentación y publicación estable.

## Saltos de sección DOCX
- Se corrige el tratamiento de `w:type="nextColumn"`: avanza a la columna siguiente de la página actual y aplica la configuración de columnas de la sección entrante sin forzar un salto de página. Se añade una prueba OOXML sintética que verifica que la salida permanece en una sola página.

- Se implementan también los saltos OOXML `oddPage` y `evenPage`: la sección comienza en una página con paridad correcta y se inserta una página en blanco cuando corresponde. Prueba de regresión automatizada añadida; CI pendiente.


## Encabezados y pies por sección DOCX
- `readDocx` carga los encabezados y pies vinculados a cada sección mediante sus relaciones OOXML. Si una sección posterior omite una referencia, hereda el contenido de la sección anterior (vincular al anterior). El renderizador selecciona el encabezado/pie correspondiente a la sección activa. Se añade una regresión sintética para cambio de encabezado, pie e herencia; CI pendiente.

- Se corrige además la selección del encabezado/pie al serializar: el renderizador conserva qué sección generó cada página, evitando que el callback tardío aplique el encabezado de la última sección a todo el documento.


## Encabezados y pies de primera página y páginas pares
- `readDocx` reconoce las referencias OOXML `default`, `first` y `even`, el indicador `w:titlePg` y la opción global `w:evenAndOddHeaders`. Conserva el contenido por variante y lo hereda entre secciones cuando falta una referencia.
- El renderizador selecciona la variante de primera página de sección o la variante par cuando el documento activa páginas pares/impares. Se añade prueba de lectura de las seis partes. Validación CI pendiente.


## Paginación de tablas DOCX: repetición de encabezados
- La repetición de encabezados ahora se limita al grupo contiguo de filas marcadas al principio de la tabla. Las filas marcadas en mitad del cuerpo ya no se repiten como encabezado global.
- Antes de repetir el encabezado se comprueba que su altura combinada con la fila de datos que inicia la página quepa en el área imprimible. Si no cabe, se prioriza evitar el desbordamiento de la fila y se omite la repetición en esa página.
- Las filas altas pueden continuar entre bloques completos y los párrafos largos dentro de una celda se dividen por líneas, sin cortar glifos ni duplicar texto. Imágenes y objetos siguen siendo atómicos; las filas con celdas combinadas verticales no se fragmentan. Cuando una combinación vertical atraviesa un salto de página, se cierran y reabren sus bordes horizontales en ambas páginas. Hay regresiones para filas de 24 párrafos, un párrafo de 420 palabras y bordes de celdas combinadas.


## Paginación avanzada de tablas DOCX — validación
- Las filas altas se continúan entre bloques completos y los párrafos largos se dividen por líneas dentro de sus celdas.
- Las combinaciones verticales mantienen el borde de cierre en la página anterior y el de reapertura en la siguiente; las filas combinadas permanecen atómicas.
- La regresión verifica el salto real y los dos bordes. GitHub Actions #49357520629 pasó 36/36 pruebas en Node.js 18, 20, 22 y 24, y el job PDF/A con veraPDF terminó correctamente.


## Paginación de párrafos en tablas DOCX
- Los párrafos largos se dividen por líneas cuando superan el espacio imprimible; el reparto evita fragmentos de una sola línea cuando hay margen para reequilibrar.
- Se respeta `w:keepLines` cuando el párrafo cabe en una página y `w:keepNext` agrupa títulos con el párrafo siguiente cuando el conjunto cabe en el área imprimible.
- Pruebas de regresión para control de líneas viudas y para un encabezado `keepNext` que debe pasar junto con su texto. La matriz inicial pasó 37/37 pruebas; las mejoras posteriores de flujo principal y tabla se validan en GitHub Actions #49361425384 con 39/39 pruebas en Node.js 18, 20, 22 y 24.


## Reglas keepNext en el flujo principal DOCX
- Fuera de tablas, el renderizador mide la altura real de cadenas de párrafos consecutivos con `w:keepNext` y mueve el grupo a la página siguiente cuando cabe completo, pero no queda espacio suficiente en la página actual.
- Si el último párrafo de la cadena tiene `w:keepNext` y precede directamente a una tabla, también reserva la primera fila de esa tabla para mantener el título con el contenido que introduce.
- Regresiones para encabezado seguido de párrafo y encabezado seguido de tabla. GitHub Actions #49361425384 pasó 39/39 pruebas en Node.js 18, 20, 22 y 24; validación PDF/A todavía en curso al registrar este estado.


## Validación de combinaciones verticales DOCX
- Las continuaciones `w:vMerge` se aceptan solo cuando la fila anterior conserva una celda combinada activa con el mismo inicio y extensión de columnas.
- Las continuaciones huérfanas y las que cambian `w:gridSpan` se normalizan como celdas no combinadas, evitando prolongaciones y bordes falsos.
- Se añaden regresiones sintéticas para ambos casos. La división de filas que contienen combinaciones verticales sigue deliberadamente desactivada hasta resolver cómo distribuir el contenido de la celda combinada sin duplicarlo ni perderlo.


## Estado consolidado — 14 de diciembre de 2026

Esta sección sustituye las notas de estado anteriores cuando describen limitaciones ya resueltas o validaciones todavía no ejecutadas en la punta actual.

- Punta inspeccionada antes de esta tanda: `02f40fbda9bbe2b5a34ef96664639535d689fff3` (sincronización de artefactos en el commit `02f40fb`).
- PR #3 continúa abierto y sin fusionar. PR #5 continúa abierto en borrador; no se ha fusionado ninguno.
- La conversión DOCX ya incluye división por líneas de párrafos largos dentro de filas, repetición del bloque inicial de cabeceras y continuidad visual de bordes para combinaciones verticales entre páginas. Las filas que contienen celdas combinadas verticales permanecen atómicas; no se afirma que puedan dividirse conservando una celda combinada.
- Se incorporaron saltos de sección, columnas desiguales, `nextColumn`, `oddPage`/`evenPage`, encabezados y pies por sección y variantes first/even. El equilibrado automático de columnas de secciones continuas y algunos objetos gráficos complejos siguen limitados.
- El lector ZIP/OOXML valida EOCD, directorio central, cabeceras locales, descriptores, solapamientos, nombres, límites de expansión y CRC. ZIP64, multidisco y cifrado siguen sin soporte.
- La matriz CI documentada para el endurecimiento ZIP/OOXML (`49338623944`) pasó en Node.js 18, 20, 22 y 24. La ejecución más reciente observada antes de esta tanda (`49363084509`, SHA `02f40fb`) terminó con `action_required` y cero jobs; por tanto no se considera una ejecución de pruebas aprobada para esa punta.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- ESM, CommonJS y contratos de tipos TypeScript están configurados en `package.json` y en las configuraciones de compilación. La publicación npm estable, revisión final del paquete y pruebas de estrés/memoria siguen pendientes.
- Esta tanda optimiza CRC-32 del lector ZIP mediante una tabla de 256 entradas y añade el vector estándar `123456789 → 0xCBF43926`. La validación CI de este cambio queda pendiente hasta que GitHub ejecute el workflow para el nuevo commit.

### Pendientes prioritarios
1. Ejecutar y revisar CI de la punta nueva en Node.js 18/20/22/24 y la tarea veraPDF.
2. Ampliar fixtures DOCX de Word y LibreOffice para imágenes, objetos gráficos, estilos heredados, tablas anidadas y transiciones de sección.
3. Añadir pruebas de carga reproducibles para ZIP/DOCX/PDF con medición de tiempo y memoria, sin umbrales dependientes del hardware.
4. Resolver o documentar con pruebas las limitaciones de columnas continuas y objetos OOXML indivisibles.
5. Completar auditoría de distribución, licencia, ejemplos y preparación de publicación.


## PNG: validación estructural, memoria y transparencia

- `decodePng` y `pngInfo` comparten un lector de chunks que valida CRC-32, límites de longitud, orden IHDR/IDAT/IEND, chunks IDAT contiguos, fin exacto del archivo y rechaza chunks críticos desconocidos.
- Se validan profundidad de bits por tipo de color, métodos PNG, dimensiones y máximo de 12 millones de píxeles. La expansión zlib se limita al tamaño calculado de las pasadas (incluido Adam7); también se valida el filtro de cada fila y el tamaño exacto de los datos.
- Se limita a 16 MiB la expansión de perfiles iCCP; se verifican paletas e índices y se interpreta tRNS en imágenes indexadas, escala de grises y RGB.
- Las regresiones cubren chunks/CRC corruptos, límites, filtros, profundidades, paletas, tRNS y datos inflados truncados/sobrantes.
- CI #49365156293 aprobó compilación y pruebas en Node.js 18/20/22/24 y veraPDF. CI #49365540717 aprobó la misma matriz y veraPDF para transparencia tRNS. CI #49365805971 aprobó compilación y pruebas en Node.js 18/20/22/24, veraPDF PDF/A y qpdf PDF/X para esta revisión.


## GIF: lector de primer cuadro y validación LZW

- El lector GIF reconoce cabeceras GIF87a/GIF89a, valida dimensiones del lienzo y del cuadro, tablas globales/locales y límites de todos los subbloques antes de leerlos.
- El decodificador LZW limita el diccionario a 4096 entradas, comprueba códigos y cadenas, exige el código EOI y exactamente los píxeles declarados. Rechaza secuencias truncadas y referencias de paleta fuera de rango.
- Se corrige la lectura del índice transparente GCE y se conserva el canal alfa cuando el primer cuadro ocupa solo una región desplazada del lienzo.
- El máximo del lienzo y del cuadro es de 12 millones de píxeles. Se mantiene el alcance declarado: se decodifica el primer cuadro; no se implementa composición/animación de todos los cuadros.
- CI #49367391191: compilación y pruebas en Node.js 18/20/22/24, veraPDF y qpdf completadas correctamente. El workflow terminó cancelado por una ejecución posterior, pero todos sus jobs de validación terminaron en éxito. La punta documental #49367618581 también pasó los cuatro Node, veraPDF y qpdf.


## Verificación consolidada de imágenes y distribución — 14/12/2026

- PNG: CI #49365805971 aprobó compilación, pruebas Node 18/20/22/24, veraPDF PDF/A y qpdf PDF/X.
- GIF: CI #49367391191 aprobó compilación, pruebas Node 18/20/22/24, veraPDF PDF/A y qpdf PDF/X. Su estado global quedó cancelado por una ejecución posterior, pero los cinco jobs de validación terminaron con éxito.
- Documentación y distribución de la punta: CI #49367618581 terminó `success`, con los cuatro Node, veraPDF y qpdf en éxito.
- Últimos cambios publicados: endurecimiento de PNG/GIF, transparencia tRNS/GCE, límites de memoria y documentación. No se ha fusionado PR #3 ni PR #5.


## Verificación BMP — 14/12/2026

- CI #49368457205 terminó en `success`: matriz Node.js 18/20/22/24, compilación, pruebas automatizadas, veraPDF PDF/A-1b/2b/3b y comprobación qpdf PDF/X.
- La verificación normativa corresponde a los fixtures generados por el workflow; no certifica automáticamente cualquier documento o imagen que procese la biblioteca.


## JPEG: límites de segmentos y perfiles ICC

- `jpegInfo` valida longitud y límites de todos los segmentos antes de leer campos, comprueba las longitudes SOF/SOS, dimensiones y factores de muestreo.
- Se limita la imagen a 12 millones de píxeles para acotar las asignaciones del decodificador.
- Los segmentos ICC APP2 se reconstruyen solo si la secuencia está completa, sin duplicados y con un máximo de 16 MiB; secuencias incompletas o inconsistentes no se exponen como perfil válido.
- El decodificador comprueba que cada segmento no salga de los límites del archivo antes de procesarlo.
- Regresiones para cabeceras JPEG sintéticas, segmentos truncados y dimensiones excesivas.
- CI #49369309447 terminó en `success`: Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b y qpdf PDF/X aprobados.


## Cobertura OOXML adicional — 14/12/2026

- La prueba de profundidad XML ahora verifica `word/document.xml`, `word/settings.xml`, `word/styles.xml`, `word/numbering.xml`, `word/theme/theme1.xml` y `docProps/core.xml` de forma independiente.
- Cada parte auxiliar se prueba dentro de un paquete DOCX válido para confirmar que el límite de 128 niveles se aplica también fuera del documento principal.
- Se conserva una regresión positiva para un DOCX mínimo válido.
- La validación automatizada de este último cambio queda pendiente de la ejecución CI asociada al commit.


## Tablas DOCX: columnas omitidas y combinaciones verticales — 14/12/2026

- Cada celda conserva su posición inicial en la cuadrícula de tabla, calculada a partir de `w:gridBefore` y `w:gridSpan`.
- La continuidad de `w:vMerge` compara posiciones reales de cuadrícula, evitando falsos huérfanos cuando Word omite celdas iniciales de una fila.
- `gridBefore` se limita a enteros seguros entre 0 y 1000; valores inválidos generan advertencia y se normalizan a cero.
- Prueba añadida para una combinación vertical desplazada válida y para un `gridBefore` inválido.
- CI de esta tanda pendiente.

## Renderizado DOCX: respetar columnas omitidas — 14/12/2026

- El cálculo geométrico de las celdas ahora utiliza la posición `gridStart` derivada de `w:gridBefore`, no un contador que siempre comienza en cero.
- Se conserva el hueco inicial al calcular ancho, desplazamiento horizontal y bordes de celdas; la detección de continuación vertical también consulta la posición real.
- La regresión existente verifica explícitamente las posiciones de cuadrícula de ambas filas. La validación CI de esta corrección queda pendiente.

## Validación de cuadrícula DOCX: columnas finales omitidas — 14/12/2026

- Se interpreta `w:gridAfter` como el número de columnas omitidas al final de una fila, con rango entero permitido de 0 a 1000.
- Los valores inválidos generan advertencia y se normalizan a cero.
- Se advierte cuando la suma de columnas iniciales omitidas, spans de celdas y columnas finales omitidas excede las columnas declaradas en `w:tblGrid`.
- Añadidas regresiones para valor válido, negativo, decimal, excesivo, combinación de huecos iniciales/finales y desbordamiento de cuadrícula. CI pendiente.


- DOCX: `w:cantSplit` se respeta cuando la fila cabe en una página; las filas más altas que el área imprimible se fragmentan entre bloques. La regresión de 24 párrafos pasó en CI #49387318883 (57/57 en Node.js 18/20/22/24).


## Filas DOCX sin celdas explícitas — 14/12/2026
- El renderizador conserva los bordes exteriores y horizontales de una fila cuya cuadrícula completa se representa mediante `w:gridBefore`/`w:gridAfter`, aunque no contenga elementos `w:tc`.
- Se añade una regresión para la fila vacía y sus cuatro bordes. La primera ejecución detectó una expectativa de coordenadas incorrecta en la prueba (el ancho real de dos columnas de 1000 twips es 100 pt); se ajustó la aserción a la geometría declarada. La nueva ejecución de CI queda pendiente.


## Filas omitidas dentro de tablas DOCX — 14/12/2026
- Se amplía la regresión de `gridBefore`/filas vacías para cubrir una fila completamente omitida entre dos filas con celdas. Se comprueban los bordes horizontales interiores y la continuidad de los bordes exteriores. CI pendiente.

- La primera ejecución de la prueba de fila vacía intermedia encontró que el fixture no configuraba fuentes DejaVu para sus párrafos. Se corrigió el fixture; nueva CI pendiente.


## PDF/X: integridad de tabla ICC — 15/12/2026

- El preflight del OutputIntent valida la estructura binaria del ICC incrustado: cabecera v2/v4, clase `prtr`, espacio CMYK, PCS Lab/XYZ, tamaño declarado y tabla de etiquetas.
- Cada firma de etiqueta debe ser única e imprimible; offsets alineados a cuatro bytes, bloques con tamaño mínimo y dentro del perfil. Se rechazan solapamientos parciales y se permiten referencias compartidas al mismo bloque.
- Controles negativos añadidos para tabla truncada, firma duplicada, offset desalineado, versión no admitida y bloque fuera de rango.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PDF/X: validación de streams de fuentes — 15/12/2026

- El preflight exige que FontFile/FontFile2/FontFile3 resuelvan a streams incrustados y declaren una longitud positiva.
- Los CharProcs Type3 deben resolver a streams con longitud entera no negativa; se conserva la posibilidad de glifos vacíos.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PDF/X: rangos de máscaras color-key de imágenes — 15/12/2026

- Se valida la cantidad exacta de límites de /Mask color-key según los componentes del espacio de color de la imagen.
- Se comprueba que cada límite sea entero, no exceda el máximo representable por /BitsPerComponent y que cada intervalo esté ordenado.
- Resolución de DeviceGray/RGB/CMYK, alias /ColorSpace, ICCBased, Indexed, Separation y DeviceN.
- Pruebas negativas/positivas incorporadas al preflight estructural. CI del commit nuevo pendiente.

- Complemento: máscaras stencil indirectas verificadas por tipo, BPC=1, ausencia de ColorSpace y dimensiones coincidentes; regresiones negativas añadidas.


## Corrección de regresión de máscaras stencil — 15/12/2026

- Se corrigieron los fixtures negativos: ahora una imagen principal referencia realmente la máscara stencil indirecta, en lugar de probar una máscara como XObject independiente.
- La ejecución anterior detectó este defecto de fixture (no del control en sí); se requiere repetir CI para confirmar el caso corregido.

- Sobreimpresión: endurecido `/OPM` para aceptar solo número entero 0 o 1; cadenas como `"1"` son rechazadas. Prueba negativa agregada.


## PDF/X: parámetros de tint transforms — 15/12/2026

- `/FunctionType` ahora debe ser un entero PDF válido (0, 2, 3 o 4), sin coerción desde texto.
- Para FunctionType 2 se comprueba `/Domain` con pares finitos y crecientes, `/N` positivo y `/C0`/`/C1` finitos y de igual dimensión; se respetan defaults cuando se omiten.
- Regresiones negativas para FunctionType textual, exponente no positivo, vectores incompatibles y dominio invertido.
- Alcance aún parcial: falta validar de forma específica los parámetros/streams de funciones tipo 0, 3 y 4 y contrastar con preflight externo PDF/X. La CI de esta punta debe confirmar la nueva tanda.


## PDF/X: cobertura estructural de tint transforms — 15/12/2026

- FunctionType 0: stream obligatorio; /Domain y /Range finitos y ordenados; /Size con una dimensión positiva por entrada; /BitsPerSample permitido; /Encode y /Decode comprobados cuando se declaran.
- FunctionType 3: /Domain unitario, /Functions, /Bounds y /Encode coherentes; análisis recursivo de subfunciones con límite de profundidad.
- FunctionType 4: /Range y stream calculador obligatorios. Aún falta interpretar el programa calculador para comprobar su semántica y límites de ejecución.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PDF/X: aridad de subfunciones stitching — 15/12/2026
- FunctionType 3 ahora verifica que cada subfunción tenga un único intervalo de entrada y que todas produzcan la misma cantidad de componentes.
- Si el FunctionType 3 declara /Range, su dimensión debe coincidir con la salida de las subfunciones.
- Se añaden fixtures positivos y negativos para una función stitching con subfunciones de aridad incompatible. Es una validación estructural adicional; no interpreta programas Type 4 ni sustituye el preflight PDF/X independiente.


## PDF/X: sintaxis de programas FunctionType 4 — 2026-12-15
- El preflight obtiene el stream calculador decodificado mediante qpdf y comprueba tokens, operadores permitidos, llaves balanceadas y profundidad máxima de procedimientos.
- Se limita el programa a 1 MiB, 100000 tokens y 64 niveles de anidamiento para reducir riesgo de consumo excesivo.
- Fixtures positivos y negativos cubren un programa aritmético válido, procedimiento sin cerrar y operador desconocido.
- Alcance: análisis sintáctico solamente; no ejecuta ni prueba semántica/stack del programa. No sustituye preflight PDF/X independiente.

- FunctionType 0: el preflight lee los bytes muestreados decodificados y comprueba que el stream contenga al menos la cantidad de bytes derivada de `/Size`, `/Range` y `/BitsPerSample`; limita la muestra a 64 MiB. Se agrega fixture de stream truncado.


## PDF/X: aridad de tint transforms — 2026-12-15
- Separation: `/Domain` debe declarar una entrada y la salida debe coincidir con el número de componentes del espacio alternativo.
- DeviceN: `/Domain` debe declarar una entrada por colorante; la salida debe coincidir con el espacio alternativo.
- FunctionType 3: si no tiene `/Range`, la aridad de salida se deriva de su primera subfunción (y las subfunciones siguen verificándose entre sí).
- Fixtures negativos para dimensiones incompatibles de entrada y salida. Se mantiene el alcance de preflight estructural, no certificación ISO 15930.


## Serialización numérica PDF — 16/12/2026
- `num()` rechaza valores no finitos y valores que no pueden expresarse como número PDF sin notación exponencial.
- El redondeo a tres decimales evita overflow en el producto intermedio `v * 1000`.
- Pruebas para NaN, ±Infinity, cero negativo, redondeo y límites. CI de esta punta pendiente.


## Validación de entradas ICC en tiempo de ejecución — 2026-12-16

- `ColorTransform` ahora valida las opciones en runtime: intención de renderizado limitada a perceptual/relative/saturation/absolute y compensación de punto negro estrictamente booleana.
- Las APIs públicas `IccProfile.toXyz()` y `fromXyz()` validan intención y dimensiones/valores finitos de los vectores antes de consultar LUT o curvas.
- Pruebas negativas para intención desconocida, opciones nulas, vector incompleto, NaN, infinito y componentes fuera de [0,1].
- Evita que consumidores JavaScript sin comprobación estática generen conversiones ICC silenciosamente incorrectas.


## Preflight CMYK: visibilidad de conversiones sin ICC — 2026-12-16
- El informe previo identifica cuando formas vectoriales o imágenes RGB se convierten a CMYK mediante la aproximación matemática de respaldo sin perfiles ICC, o cuando una conversión ICC falla y recurre a ese respaldo.
- Se evita presentar una salida CMYK aproximada como conversión colorimétrica de imprenta. PDF/X mantiene el comportamiento estricto y falla en lugar de usar el respaldo.
- Pruebas para formas e imágenes RGB sin ICC.

## PDF/A: fixtures multipágina y vectoriales — 2026-12-16
- Los fixtures de veraPDF para PDF/A-1b, PDF/A-2b y PDF/A-3b ahora incluyen dos páginas, formas vectoriales, líneas y texto Unicode, ampliando cobertura más allá del documento mínimo de una página.


## CSV: lectura estructurada y validación de campos — 2026-12-16
- El conversor estándar ahora usa un parser CSV compartido que reconoce delimitadores entrecomillados, comillas escapadas, campos multilínea, BOM UTF-8 y separadores coma/punto y coma/tabulación.
- Los campos con comillas mal formadas, comillas dentro de texto no entrecomillado y caracteres tras el cierre se rechazan con ubicación de línea y columna, evitando generar tablas silenciosamente corruptas.
- Se añadieron pruebas para casos válidos y entradas mal formadas.


## DOCX: reinicios y redefiniciones de numeración — 2026-12-16
- La lectura de `word/numbering.xml` ahora aplica `w:startOverride` para reiniciar listas desde el valor indicado.
- Se admiten redefiniciones `w:lvl` por instancia `w:num`, incluyendo formato, patrón, inicio y propiedades de párrafo/caracteres.
- Los niveles inválidos y los reinicios no positivos se ignoran con advertencias, evitando alterar silenciosamente la numeración.
- Se añadieron pruebas para reinicios consecutivos, formatos redefinidos y entradas inválidas.

- Ampliada la prueba de conversión vectorial CMYK con ICC para recorrer expresamente PDF/X-1a, PDF/X-3 y PDF/X-4, verificando que los tres usan el perfil OutputIntent y no activan la conversión aproximada.


## DOCX: reinicio de niveles de listas — 2026-12-16
- Se interpreta `w:lvlRestart` en niveles abstractos y redefinidos por instancia, respetando el reinicio predeterminado por el nivel anterior y el valor `0` (no reiniciar).
- Los valores fuera del rango permitido para el nivel se notifican y se ignoran de forma segura.
- Se agregaron regresiones para listas multinivel que reinician por defecto, listas que conservan el contador entre niveles superiores y valores inválidos.


## CI PDF/A, PDF/X y numeración DOCX — 2026-12-16
- CI #1143 terminó en `success`: Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b y preflight estructural PDF/X-1a/3/4.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La implementación de `w:lvlRestart` y sus nuevas regresiones se incorporaron después de #1144; están pendientes de una ejecución completa nueva. No se atribuye a #1144 la validación de esas últimas pruebas.

- Se corrigió además la herencia de `w:lvlRestart`: una redefinición parcial `w:lvl` conserva la regla de reinicio del nivel abstracto cuando no declara una propia. Se añadió regresión para este caso.


## DOCX: numeración legal OOXML — 2026-12-16
- Se implementa `w:isLgl` para convertir todos los marcadores de nivel referenciados a decimal cuando la numeración legal está activa.
- Se respeta la herencia desde `abstractNum` y la anulación explícita en `lvlOverride`; `w:isLgl w:val="0"` desactiva la regla heredada.
- Se añadieron pruebas para formato romano original, activación legal y desactivación explícita. CI de este commit pendiente.


## Refuerzo de compatibilidad DOCX e ICC — 2026-12-16
- DOCX: se amplían los formatos de numeración con hexadecimal (`hex`), sin marcador (`none`) y dígitos encerrados en círculo (`decimalEnclosedCircle`, rango Unicode precompuesto 1–20; fuera de ese rango se conserva el número decimal).
- ICC: las curvas paramétricas de tipo 3 y 4 rechazan explícitamente pendientes negativas en su tramo lineal inferior; esta condición se valida directamente en los parámetros, sin depender del muestreo de 1024 puntos.
- Se añadieron regresiones para las tres representaciones DOCX y para curvas ICC tipo 3/4 crecientes y decrecientes.

- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

- Ajuste DOCX: `numFmt=none` ahora suprime el marcador completo (incluidos los literales de `lvlText`) en lugar de dejar puntuación residual.


## DOCX y sincronización de distribución — 2026-12-16
- Se amplía `fmtNum` con `decimalEnclosedParen`, `decimalEnclosedFullstop` y `decimalFullWidth`; las pruebas cubren rangos Unicode 1–20, fallback decimal en 21 y el tabulador final del marcador.
- CI #1166 (run 49760901207), sobre HEAD `3b4e566e0edc05c57aa908bf54e384e70a359db0`, terminó en `success`.
- Auditoría de empaquetado: `package.json` publica desde `dist`, pero el paso que debía actualizar esa carpeta estaba condicionado a `push`, aunque el workflow escucha `pull_request` y `workflow_dispatch`. Se corrige para que el job Node 24 actualice `dist` en la rama del PR del mismo repositorio; el siguiente run debe verificar la generación y el push automático.


## DOCX: integridad de numbering.xml — 2026-12-16
- El parser identifica `abstractNumId`, `numId`, `ilvl` y `lvlOverride` duplicados y omite las definiciones posteriores, conservando la primera de forma determinista.
- Las instancias que referencian un `abstractNumId` inexistente se descartan con advertencia en lugar de crear una numeración sin definición.
- Se agregaron regresiones para las cuatro colisiones y la referencia huérfana. Validación CI de esta tanda pendiente.


## ICC: integridad de rangos de tags — 2026-12-16
- Se amplió la cobertura del parser para diferenciar el uso válido de un mismo bloque ICC por varios tags de un solapamiento parcial inválido.
- También se cubren firmas duplicadas. Las pruebas se ejecutarán en la siguiente CI de la rama.


## ICC: firmas del directorio de etiquetas — 2026-12-16
- `IccProfile` rechaza firmas de etiqueta con bytes de control o fuera del ASCII imprimible.
- Se añadieron regresiones para ambos casos inválidos y para el espacio ASCII como límite imprimible válido.
- La CI de esta tanda debe confirmar build y pruebas en Node 18/20/22/24, además de los validadores PDF/A y PDF/X.


## Estado de verificación de la punta — 16/12/2026

- HEAD inspeccionado antes de esta actualización: `bac7292abbbeada1cd3474a4cd907fb07de07c14` (`build: refresh ESM and CommonJS distribution`). La rama sigue siendo `work/continue-pdf-library`; PR #5 continúa abierto, en borrador y sin fusionar.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Después de esa ejecución se publicaron cambios de integridad de firmas del directorio ICC (rechazo de firmas que no sean cuatro caracteres ASCII imprimibles, con cobertura de controles y espacio ASCII). El HEAD actual incluye esos cambios y la distribución ESM/CommonJS regenerada.
- La ejecución #49764661548 (run #1187), disparada por el commit de sincronización generado por `github-actions[bot]`, terminó `action_required` y no creó jobs; no es un resultado PASS ni un fallo de pruebas. Requiere autorización de GitHub para ejecutar el workflow. Por ello, los cambios ICC posteriores a #1166 todavía necesitan una ejecución completa de CI.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- No se declara certificación normativa independiente PDF/X ni se modifica el estado de conformidad PDF/A más allá de los fixtures concretos aprobados por veraPDF.


### Corrección de la verificación ICC — 16/12/2026

- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Por tanto, los cambios de parser ICC de esa punta sí tienen CI completa aprobada. La ejecución #49764661548 (#1187) corresponde al commit automático posterior de regeneración de distribución ESM/CommonJS y quedó `action_required` sin jobs; no invalida el resultado #1186 ni demuestra un fallo de código.
- La actualización documental de este archivo no modifica código fuente ni artefactos de distribución. El PR sigue abierto y en borrador; no se fusiona.


## CMYK: gestión ICC estricta — 16/12/2026

- Se añadió la opción pública `requireIccColorManagement: true` para salidas `profile: "cmyk"`. Requiere un ICC CMYK de destino (`iccCmyk` o `colorManagement.cmykProfile`) y no permite desactivar la gestión ICC.
- En modo estricto, los errores de transformación no se degradan a la fórmula aproximada RGB→CMYK y las imágenes CMYK sin ICC de origen se rechazan. Los valores CMYK introducidos explícitamente como componentes CMYK siguen siendo valores de dispositivo.
- Se añadieron regresiones para perfil ausente, desactivación de gestión, opción mal tipada y emisión de operadores DeviceCMYK. README y CHANGELOG actualizados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Los commits de esta tanda posteriores a ese HEAD requieren una nueva ejecución completa. No se afirma que el modo estricto esté validado hasta que pasen compilación, regresiones y CI.


### Ampliación de CMYK ICC — 16/12/2026

- Se detectó y corrigió una regresión de compatibilidad en la prueba de generación PDF/X: el mensaje de error al desactivar la gestión ICC debía conservar el diagnóstico anterior esperado por el generador de fixtures. La ejecución #1192 falló en el paso de generación de fixtures por esa discrepancia de texto, no por una validación de PDF generado; el paso se detuvo antes de qpdf/Kura. El cambio de diagnóstico se publicó en `51c70b5`.
- La ejecución #1191 terminó en `success` sobre el HEAD anterior a la tanda CMYK estricta, incluyendo Node.js 18/20/22/24, veraPDF y preflight PDF/X estructural.
- CMYK estricto ahora exige ICC CMYK de destino clase Output (prtr), PCS Lab/XYZ y las tablas de transformación de perfil requeridas. Los operadores de texto y vectores, imágenes convertidas y alternativos de Separation/DeviceN se etiquetan con un espacio ICCBased CMYK. El informe identifica estas salidas como CMYK y no como tintas planas.
- Se añadieron pruebas para perfil ausente, opción inválida, clase de perfil monitor, prohibición de fallback aproximado, operadores ICCBased, imágenes, Separation y DeviceN. La ejecución CI sobre la punta actual debe confirmar build, regresiones y validadores externos; no se declara aprobada todavía.


### Fixture de integración CMYK FOGRA39 — 16/12/2026

- Se amplió `scripts/generate-pdfx-fixtures.mjs` para producir `.tmp/pdfx/cmyk-icc-managed.pdf` con el perfil FOGRA39 real y modo ICC estricto. El documento cubre texto/vector RGB, imagen RGBA con máscara alfa, Separation y DeviceN; valida el uso de ICCBased CMYK y ausencia de conversión aproximada.
- El job qpdf existente comprueba automáticamente todos los PDF del directorio, por lo que también valida la sintaxis del nuevo fixture CMYK sin tratarlo como PDF/X ni enviarlo a Kura.
- La última CI de código antes del fixture (#1213, HEAD `b43a98de98a18e38a40a8d9951dc8a7296156ff3`) ya aprobó Node.js 22; la matriz restante estaba ejecutándose. El fixture y commits posteriores requieren su propia ejecución completa.


### Resultados CI de CMYK ICCBased y ampliación de ICC de origen — 16/12/2026

- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- El modo CMYK ICCBased superó build y regresiones en esa punta; el preflight PDF/X y veraPDF también permanecieron aprobados. Ese run no incluía aún el nuevo fixture FOGRA39 independiente ni el rechazo de ICC de origen corruptos/mal emparejados.
- La punta posterior incorpora el fixture FOGRA39 ICCBased para qpdf y pruebas que rechazan perfiles de imagen corruptos o incompatibles con sus canales. CI #1217 (run `49766938268`) quedó en cola al registrar esta actualización; sus resultados no se dan por aprobados hasta su finalización.


### Verificación de fixture FOGRA39 y gestión de grises — 16/12/2026

- CI #1224 (run `49767405875`), sobre commit `b73a60d4b1aa04cf2b63e8b4fb5e9df4691a25a3`, terminó en `success`: Node.js 18/20/22/24, preflight estructural PDF/X-1a/3/4 con qpdf/Kura y veraPDF PDF/A-1b/2b/3b aprobados.
- El fixture independiente `cmyk-icc-managed.pdf` generado con FOGRA39 real superó la autocomprobación de operadores ICCBased y el `qpdf --check` del conjunto de fixtures. No se presentó como PDF/X ni se envió a Kura.
- La primera ejecución del fixture falló únicamente porque los streams comprimidos impedían la inspección textual interna de los operadores; se corrigió usando streams sin comprimir en el fixture de diagnóstico. La nueva ejecución #1224 aprobó.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La siguiente ampliación incorpora conversión ICC de imágenes GRAY a CMYK: usa perfil ICC de origen cuando existe, rechaza imágenes grises sin perfil en modo estricto y advierte cuando el modo de compatibilidad las asigna a tinta K. Sus pruebas y la matriz CI están pendientes.


### CI completa: gestión ICC de grises y FOGRA39 — 16/12/2026

- CI #1225 (run `49767612225`), sobre commit `3a6dd6da616601370ca91313f8eead830fd91cf9`, terminó en `success`: Node.js 18/20/22/24, PDF/X estructural (qpdf/Kura) y veraPDF PDF/A-1b/2b/3b aprobados.
- La punta verificada incluye conversión ICC de imágenes GRAY a CMYK, rechazo estricto de imágenes grises sin ICC de origen, fallback K-only con advertencia en modo compatible, el fixture FOGRA39 ICCBased y las pruebas de perfiles incrustados inválidos/mal emparejados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


### PDF/A-3b: archivos asociados — 16/12/2026

- Se implementó `DocumentOptions.attachments` y el tipo `PdfA3Attachment`, exclusivo de PDF/A-3b. Se validan nombres sin rutas/control/bidi, duplicados, Buffer, MIME type, relación AFRelationship, descripción y ModDate.
- Cada archivo se genera como EmbeddedFile con MIME Subtype, Params (Size, MD5 CheckSum y ModDate), FileSpec F/UF/Desc/EF/AFRelationship, entrada en Catalog AF y en Names/EmbeddedFiles. Los nombres del árbol se ordenan por bytes de su representación PDF y el catálogo no declara adjuntos en otros perfiles.
- El fixture de veraPDF para PDF/A-3b ahora incluye source-data.json; se agregaron regresiones para estructura, contenido y rechazos en PDF/A-1b/2b, PDF estándar y PDF/X.
- CI #1239 estaba ejecutándose al comenzar esta actualización; la rama contiene correcciones posteriores a las primeras pruebas fallidas de compilación en la expresión MIME. No se da por validada la nueva función hasta que compile y veraPDF apruebe el fixture PDF/A-3b con adjunto.


### CI completa de PDF/A-3b con adjuntos — 16/12/2026

- CI #1239 (run `49768321239`), sobre commit `9b8d91956c27f12af9a45d15091fd9a6463c3145`, terminó en `success`.
- Node.js 18/20/22/24: PASS. PDF/X-1a/3/4 con qpdf/Kura: PASS. veraPDF PDF/A-1b/2b/3b: PASS; el fixture PDF/A-3b incluyó `source-data.json` como archivo asociado e incrustado.
- Se confirma la estructura AF del catálogo, EmbeddedFiles name tree, MIME Subtype, FileSpec F/UF, AFRelationship y Params en el fixture de PDF/A-3b, validada externamente por veraPDF.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


### Revalidación de PDF/A-3 y preflight PDF/X — 16/12/2026

- CI #1244 (run `49768474449`), sobre commit `0ba1413ac1f8d9cc29437018c58bc090b475ba75`, terminó en `success`: Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b (incluido adjunto JSON en PDF/A-3b) y preflight PDF/X-1a/3/4 con qpdf/Kura aprobados.
- El tipo público `PdfA3Attachment` y `PdfA3AttachmentRelationship` se exportó también desde `src/index.ts` para que los consumidores TypeScript puedan importar los tipos directamente. La validación de esa exportación está en CI #1247.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


### CMYK: inspección numérica de valores emitidos — 16/12/2026

- El fixture FOGRA39 ahora calcula la transformación esperada de RGB #D02020 con ColorTransform(sRGB, FOGRA39) y busca en el contenido real del PDF los cuatro valores CMYK emitidos por ICCBased, con tolerancia de 0.00051 para el redondeo de serialización a tres decimales.
- Esta regresión comprueba valores CMYK reales, no solo la presencia del perfil ICC ni el uso de un operador CMYK. El fixture también mantiene pruebas de vectores, texto, imagen RGBA, Separation y DeviceN.
- CI #1250 (run `49768995703`) estaba ejecutando la matriz Node.js al registrar este cambio; el preflight PDF/X/Kura/qpdf y veraPDF de esta ampliación quedan pendientes.
- La exportación pública de tipos PDF/A-3 desde `src/index.ts` superó CI #1247 (run `49768703535`), con matriz Node 18/20/22/24, veraPDF y preflight PDF/X aprobados.


### CI completa con comparación numérica FOGRA39 — 16/12/2026

- CI #1254 (run `49769200746`, punta del evento `621a23ef8070c728939aa0aeaa7d550d36c98416`) terminó en `success`.
- Node.js 18/20/22/24: PASS. PDF/X-1a/3/4: generación y preflight estructural PASS; qpdf y Kura PASS. PDF/A-1b/2b/3b: veraPDF PASS.
- El fixture FOGRA39 verificó los cuatro valores CMYK realmente emitidos en el contenido ICCBased contra la transformación sRGB→FOGRA39 esperada, con tolerancia de 0.00051 por redondeo a tres decimales. También confirmó ausencia de operadores RGB, imagen RGBA convertida a ICCBased CMYK, tintas Separation y DeviceN.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


### Límite explícito de adjuntos PDF/A-2 — 16/12/2026

- PDF/A-1 no permite archivos incrustados. PDF/A-2 admite únicamente adjuntos PDF/A conformes de las partes 1 o 2; la API actual los rechaza deliberadamente porque todavía no valida la conformidad individual de cada PDF adjunto con veraPDF antes de incrustarlo.
- PDF/A-3b sí admite los archivos asociados de formato general implementados y validados. La restricción de PDF/A-2 queda registrada como trabajo pendiente, no como una prohibición normativa absoluta.


### CI completa posterior a correcciones del fixture — 16/12/2026

- CI #1262 (run `49769815488`, HEAD `49bdba22d26f4a2ac480414cab99648b695c908a`) terminó en `success`.
- Node.js 18/20/22/24: PASS. PDF/X-1a/3/4: generación y preflight estructural PASS; qpdf y Kura PASS. PDF/A-1b/2b/3b: veraPDF PASS, incluyendo el adjunto JSON PDF/A-3b.
- El fixture FOGRA39 inspecciona operadores ICCBased del PDF, compara numéricamente los cuatro componentes CMYK emitidos contra ColorTransform(sRGB, FOGRA39), comprueba que no queden operadores RGB y que la imagen RGBA se haya convertido a CMYK ICCBased. Todas esas comprobaciones pasaron.
- Los intentos #1255 y #1257 quedaron fallidos por una línea residual del antiguo matcher regex en el script del fixture (no por un PDF generado); se eliminó esa línea y #1262 validó el script corregido.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


### Distribución publicada — 16/12/2026

- El job Node.js 24 de la CI aprobada regeneró la distribución ESM/CommonJS. Se inspeccionaron `dist/document.js` y `dist/cjs/document.js`: ambos incluyen la gestión ICCBased CMYK, conversión GRAY y archivos asociados PDF/A-3.
- `dist/index.d.ts` exporta `PdfA3Attachment` y `PdfA3AttachmentRelationship` desde el punto de entrada público.
- El commit automático de distribución `5cd5cfec98bb2bdfe61cddd779b71fa388a1c93a` quedó en el historial de la rama. Su workflow posterior aparece `action_required` sin jobs por la política de aprobación para el actor bot; el build/test Node 24 que produjo los artefactos sí terminó PASS en CI #1262.

## Seguimiento CI de anotaciones PDF/X — 16/12/2026
- La ejecución #1108 (run 49751024087) completó PASS en Node.js 18/20/22/24 y veraPDF PDF/A-1b/2b/3b. El job PDF/X estructural falló en una aserción del propio test: el control negativo de /Rect indirecto esperaba una subcadena distinta a la emitida por el preflight; qpdf había validado los seis fixtures PDF/X y la generación de fixtures terminó correctamente.
- La rama actual contiene la corrección de la expectativa de prueba (sin Rect de cuatro números PDF finitos). No se considera validada hasta que una nueva ejecución completa confirme el preflight estructural y Kura.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Commit más reciente de esta tanda: `2f6af4bc41e1fa1ae59e591aa2b4c1f55f039127`, ajuste de robustez en la aserción negativa de /Rect indirecto. No altera reglas PDF/X ni código generador.
- GitHub Actions no devolvió una ejecución asociada a ese SHA al comprobar los eventos push/pull_request; la validación automatizada de esta punta sigue pendiente.

## Preflight PDF/X: geometría de cajas y anotaciones — 16/12/2026
- `assertAnnotationRules` ahora valida que `TrimBox` (o `ArtBox` cuando no hay `TrimBox`) tenga cuatro coordenadas numéricas finitas y dimensiones estrictamente positivas antes de calcular intersecciones de anotaciones. Esto evita que NaN, cadenas, cajas invertidas o de área cero hagan que la comprobación de área imprimible se omita.
- Se añadieron negativos para cajas invertidas, degeneradas, no finitas y con coordenadas no numéricas; además, se ampliaron los casos de Rect de anotación invertido y de área cero en los tres perfiles.
- Commits: `12b672e739defb821f2170d10d45c01a895f5e1a` (regresiones Rect) y `20a24371277e6d9b7e2c14488b3bfbde638c456b` (validación de TrimBox/ArtBox).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## CMYK/PDF/X: corrección de conversión ICC para grises RGB — 16/12/2026
- Se eliminó el bypass K-only de `cmykOf` cuando existe `ColorTransform`: los neutros RGB de texto y vectores se convierten ahora a través del perfil RGB y el perfil CMYK de destino.
- La corrección cubre el perfil CMYK con `requireIccColorManagement: true` y los perfiles PDF/X-1a, PDF/X-3 y PDF/X-4, donde el OutputIntent debe gobernar la conversión.
- Se añadió una prueba que compara los cuatro valores CMYK emitidos con la conversión ICC numérica de referencia.
- Commits de implementación/prueba: `92b9ae18129dc3917093767d621b5f24a63cc082`, `e05c385aac5699bdeb4a21667e479825fcd469b2`, `9ac655bc1f8e7048ea3cc85d5ff9a5097ceba3b1`, `3f609f77ffee2e07841d25feb525fef6afd70e03`. El workflow sincronizó también la distribución compilada en `b44f23027272aae96f78dffb45fe6bfa100e4f70`.
- CI #1277 (run `49773052112`) aparece `action_required` y no expone jobs ejecutados; por tanto, la nueva regresión permanece pendiente. Se requiere autorización de GitHub para iniciar/verificar los jobs; no se confunde este estado con PASS ni con un fallo del código.
- PR #5 permanece abierto, en borrador y sin fusionar. No se modificó `main`.


## Validación de opciones ICC de la API pública — 16/12/2026
- `setupColorManagement` valida en runtime el tipo de `colorManagement`: solo booleano u objeto, rechazando null y arrays con un error explícito.
- `rgbProfile` y `cmykProfile` deben ser Buffer ICC cuando se proporcionan; se evita llegar a errores de parser poco claros con tipos incorrectos.
- Commit de código: `68be81c93b7e626ad3aa7808385d766dceecfe97`; regresiones: `0ee7fd3574e7a569f6177cd9915519e17d0c7879`; changelog: `4c169c72ba44d62f65e80c598447328779e90950`.
- La CI #1277 permanece `action_required` sin jobs disponibles; la última corrección y sus pruebas aún no tienen ejecución CI confirmada. No se declara PASS.


## CI: conversión ICC de neutros RGB — 16/12/2026
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Queda validada la corrección que envía grises RGB de texto/vectores a través de ICC en CMYK estricto y PDF/X-1a/3/4.
- La validación runtime añadida después para `colorManagement` y los Buffer de perfiles tiene pruebas nuevas, pero las ejecuciones #1280/#1281 quedaron canceladas por sincronización. No se marca esa ampliación como aprobada.
- La ejecución #1277 sobre el commit de distribución generado automáticamente terminó `action_required` sin jobs; no representa un fallo de código.


## DOCX: valores OOXML de combinación vertical — 16/12/2026
- Se corrigió el parser de `w:vMerge`: solo `restart` y `continue` son valores explícitos válidos; la ausencia de `w:val` se interpreta como continuación según OOXML.
- Los valores desconocidos generan advertencia y no prolongan una combinación vertical. Se añadió cobertura para `restart`, `continue` y un valor no válido.
- Commits: implementación `580ba2da4042e830c957ea4ad283169e0f07cd43`; prueba `35e7eda24a8095a07c4a3a5cf58a8f1500ce684f`; changelog `7f1f7e7250e8639ec6a86d9224d0c99278f80280`.
- Pendiente: CI de esta revisión; no se declara aprobada antes de que finalice la matriz y los validadores PDF/A/PDF/X.


## DOCX: protección de numeración OOXML — 16/12/2026
- Se limita `w:ilvl` al rango OOXML 0..8 al cargar niveles abstractos; `numberPrefix` rechaza cualquier nivel fuera del rango antes de indexar los contadores.
- Se añadió prueba de regresión con nivel hostil 1.000.000.000, verificando que no altera la numeración válida ni crea una estructura de contadores desproporcionada.
- Commits de implementación y pruebas: `143087a94cf17ad89e9b16355c3033b9eb76370d`, `336fb4f8633f0f60c54d6d2710d46a7938c5397d`, `1f73660c023d33cd0ce7f46dfb0c0c9c6664780c`.
- CI #1296 todavía pendiente para esta revisión. La aprobación anterior #1292 cubre la corrección vMerge, no este nuevo endurecimiento.


## Última tanda funcional: secciones PDF y numeración DOCX — 16/12/2026
- PDF: la configuración de una sección se valida íntegramente antes de modificar estado interno. Se comprueban dimensiones, orientación, márgenes y geometría de columnas.
- PDF: al salir de un flujo multicolumna y abrir una sección, se restauran los márgenes completos de página; no se reutilizan márgenes de la columna activa.
- DOCX: un nivel `w:ilvl` ausente mantiene el valor predeterminado cero; un valor presente no entero, negativo o superior a 8 se ignora con advertencia y no altera contadores.
- Pruebas de regresión añadidas para configuración parcial, márgenes de secciones y numeración OOXML malformada.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Secciones PDF: orientación heredada y regresión de página vacía — 16/12/2026
- Si `section()` no especifica `landscape`, conserva la orientación activa de la sección/documento. Un valor explícito `true` o `false` la reemplaza.
- La prueba de sección confirma que el motor reutiliza la página inicial vacía; ahora inserta contenido antes de exigir que la nueva sección agregue una página, preservando la semántica existente.
- CI #1306 falló en los cuatro Node por una expectativa incorrecta del test (`pageCount` esperaba 2 en una página todavía vacía); no fue un fallo de compilación. La nueva revisión debe validar la corrección del test y la orientación heredada.


## Validación de tablas PDF — 16/12/2026
- `PdfDocument.table()` valida estructura de filas/cabeceras, tamaño de fuente, relleno, coordenada X, ancho total y pesos de columnas antes de iniciar el diseño.
- Rechaza pesos no finitos/no positivos, cantidad de pesos distinta del número de columnas, sumas desbordadas y columnas cuyo ancho no supera el doble del relleno.
- Pruebas negativas verifican que una tabla inválida no mueve el cursor ni agrega páginas; se conserva una prueba positiva de renderizado.

- Ajuste de regresión: la prueba de salto de sección usa ahora un rectángulo vectorial como contenido previo, evitando depender de fuentes para comprobar la creación de página. Pendiente de CI sobre el HEAD final.


## Endurecimiento de tablas ICC/CLUT — 2026-12-16

- `Clut` valida ahora dimensiones de rejilla, canales de salida, tamaño máximo, longitud exacta del buffer y muestras finitas dentro del intervalo normalizado `[0,1]`.
- `Clut.fromFunction` valida sus parámetros antes de reservar memoria y limita el volumen máximo de muestras; las salidas del callback quedan verificadas por el constructor común.
- Se añadieron pruebas positivas de interpolación y negativas para dimensiones, buffers truncados, valores no finitos y muestras fuera de rango.
- Commits: `ec0303b463700d33d3043be2bb1471a1a7c3aae0` (implementación) y `defad13979355adbb64e4303872083fc737243ad` (pruebas).
- CI del nuevo HEAD aún pendiente; no se afirma que las pruebas estén aprobadas hasta disponer de una ejecución completa.


## Corrección de regresión CLUT ICC — 2026-12-16

- La CI #49777430814 identificó que una prueba antigua de interpolación bilineal usaba muestras `[0,1,2,3]`, fuera del rango normalizado ICC. Se actualizó el fixture a `[0,1/3,2/3,1]` y se conservaron las comprobaciones bilineales con tolerancia numérica.
- `Clut.fromFunction` inicializa ahora cada muestra con `NaN` antes de invocar el callback, de modo que una salida omitida no herede silenciosamente el valor de la muestra anterior.
- Se añadieron pruebas para callbacks que no escriben todos los canales.
- Commits: `b618cba39a3fd23e8d7ae2a264c88454f493b73e`, `0e95f7af825f60c986eee3cac84bb7ec9e565c5f` y `7ff1956e1c410c155e6abe3342088d5f57ddf782`.
- La CI de esta corrección aún debe completarse; la ejecución #49777430814 falló con 140/141 pruebas y no se considera aprobada.

## Seguimiento ICC — validación temprana de canales LUT — 16/12/2026
- Se corrigió el orden de validación de A2B/B2A: los canales de entrada/salida se verifican directamente en la cabecera antes de decodificar curvas y CLUT. Esto evita errores secundarios por offsets desplazados y conserva el diagnóstico específico de incompatibilidad.
- La CI #1339 había ejecutado 144 pruebas y falló una aserción por ese orden de validación; 143 pruebas pasaron. Los jobs PDF/X y veraPDF fueron omitidos al fallar la matriz principal.
- Commit correctivo: f9aad01004b3559f31789e3c9c23861b5244f339. La nueva ejecución de CI queda pendiente; no se presenta esta punta como PASS.


### Endurecimiento de metadatos de archivos asociados PDF/A-3 — 16/12/2026
- `src/document.ts` valida el tamaño codificado de los nombres tras normalización NFC (máximo 255 bytes UTF-8) y limita las descripciones a 4096 bytes UTF-8, además de los controles ya existentes.
- `test/smoke.test.js` incorpora negativos para nombres multibyte y descripciones extensas, y un positivo Unicode.
- README y CHANGELOG actualizados. Commits: código `fb461f3`, pruebas `4dbe04a`; documentación en esta actualización. CI pendiente; no se afirma validación hasta que la matriz y los preflight finalicen.


## DOCX: integridad de texto UTF-8 — 16/12/2026
- `src/zip.ts` ahora rechaza secuencias UTF-8 malformadas en `ZipReader.text()`; no permite que la decodificación permisiva de Node sustituya bytes por U+FFFD y altere contenido OOXML.
- Se añadió prueba negativa directa para ZIP y para la entrada por `readDocx()`.
- Commits: implementación `f8b9ed3`, pruebas `7e71ff7`; README y CHANGELOG actualizados. CI pendiente de ejecución y validación.


## PDF/X: clase del perfil ICC OutputIntent — 16/12/2026
- La validación de perfiles ICC CMYK para PDF/X exige ahora la clase ICC `prtr` (output device). Evita aceptar perfiles CMYK de monitor, escáner, device-link u otras clases que no representan el perfil de salida de impresión.
- Se añadieron seis casos negativos de clase y un caso que confirma que `prtr` pasa a la siguiente fase de validación de tags requeridos.
- Commits: código `30f5c58f417726a4c3d872eee2912037646bc338`; prueba `6823b8a9b79607e9abe5e61f8e4b8d1e896d8a70`. CI pendiente; no se declara aprobado hasta que finalicen build, matriz Node y preflight.


## Corrección de regresión de alcance ICC — 16/12/2026
- La CI #49786948951 detectó que el nuevo requisito `prtr` de PDF/X se aplicaba también al modo CMYK estricto genérico. Resultado: 149/150 pruebas aprobadas; falló el diagnóstico específico esperado para un perfil de destino `mntr`.
- Se ajustó `validatePdfxOutputProfile(requireOutputDeviceClass)` para que la clase output se exija solo al validar el OutputIntent PDF/X. La ruta CMYK estricta conserva su comprobación de clase y su mensaje de error previo.
- Commits: `b64a1f9fa7453a4bcf4f19e4df9f7cd1f55ece60` y `8fa7b43f20b6d01b2271fd34075edf4ff28c7eed`. CI pendiente.


## Corrección de tipo en validación ICC PDF/X — 16/12/2026
- La CI #49787205268 y la ejecución de documentación #49787253896 detectaron un error TypeScript: `this.spec.pdfx` es un identificador de perfil (`"1a" | "3" | "4"`), no un booleano. La llamada a `validatePdfxOutputProfile` ahora recibe `Boolean(this.spec.pdfx)`, conservando la exigencia `prtr` solo para PDF/X.
- La compilación se detenía antes de ejecutar las pruebas en Node.js 18/20/22/24; los jobs de preflight fueron omitidos por dependencia. La corrección se publica para nueva CI; todavía no se considera aprobada.


## Validación CI tras corregir el tipo de la bandera PDF/X — 16/12/2026
- La ejecución [#49787806264](https://github.com/CMarcos12/desarrollo2/actions/runs/49787806264), sobre el commit `26184055c28ee17c11b5124990e491626ae72e84`, terminó con éxito: Node.js 18/20/22/24 PASS (150/150 pruebas en cada versión), preflight estructural PDF/X-1a/X-3/X-4 PASS, Kura 1.4.1 PASS (tres positivos con cero hallazgos y tres negativos rechazados) y veraPDF PDF/A PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Después de esa ejecución se publicó `cf388fa7e93747e56bcb924a23c86ba0476e2c77`, que actualiza la distribución ESM/CommonJS generada. Esa revisión posterior requiere su propia ejecución de CI; el PASS citado corresponde al commit anterior y no se extrapola automáticamente al nuevo HEAD.


## Escritor PDF: validación defensiva de objetos — 2026-12-16

- Implementado control de límites y tipos en `PdfWriter.set()`.
- Implementada validación de referencias /Root y /Info, además del tamaño del identificador binario de 16 bytes, antes de construir el PDF.
- Se añadieron pruebas automatizadas de entradas inválidas y del camino válido.
- Commits: `9e7cf13fe2f3934dd14c092b56110515785d82f1`, `ce70ec933637b56c3969b07e7b84a15f9e395478`, `2cdb1003e1d59cc1d4fe0bd4818a2aa9be4aa39e`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## ICC: correspondencia entre dirección de LUT y tipo mAB/mBA — 16/12/2026

- Corregido un caso en el que una LUT `mBA ` podía ser aceptada bajo una etiqueta `A2B*` (o `mAB ` bajo `B2A*`) cuando ambos espacios tenían igual número de canales. La comprobación de canales no detectaba la inversión y el parser podía aplicar la secuencia de etapas incorrecta.
- `src/icc-profile.ts` y las distribuciones ESM/CommonJS ahora exigen `mAB ` para `A2B*` y `mBA ` para `B2A*`.
- Se añadieron dos regresiones RGB de tres canales, una por cada dirección. Build y CI quedan pendientes de la siguiente ejecución; no se declara todavía la tanda validada.

## ICC: rechazo de tipos LUT desconocidos — 16/12/2026

- Corregido el fallback silencioso de etiquetas LUT presentes con firma de tipo no soportada. Antes, `lut()` podía marcar el tag como ausente y continuar con otra intención disponible; ahora falla explícitamente e identifica la etiqueta y el tipo encontrado.
- Fuente TypeScript y distribuciones ESM/CommonJS sincronizadas.
- Nuevas regresiones en ambas direcciones: perfiles grises con `A2B1`/`B2A1` presentes pero tipo `zzzz`, además de `A2B0`/`B2A0` válidos; las conversiones deben rechazar las etiquetas malformadas y no usar otra intención como sustituto.
- Validación CI de esta revisión pendiente; no se marca todavía como aprobada.

## Resultado de CI — tipos LUT ICC desconocidos — 16/12/2026

- Run [#49811268590](https://github.com/CMarcos12/desarrollo2/actions/runs/49811268590), HEAD `7dd06c38d2320825de8d0e8ef871af0261a5152f`: Node.js 18/20/22/24 PASS, 167 pruebas; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/X-3/X-4 PASS; Kura 1.4.1 aceptó los tres positivos con cero hallazgos y rechazó los tres negativos con un hallazgo por perfil.
- La regresión `A2B1`/`B2A1` con firma `zzzz` fue aprobada: no se permite el fallback silencioso a `A2B0`/`B2A0`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## CMYK ICC en texto y regresión de salida — 16/12/2026

- Se añadió una regresión que dibuja dos tramos de texto con colores RGB diferentes y compara los cuatro canales CMYK serializados con los resultados de `ColorTransform` usando perfil sRGB de origen y perfil ICC CMYK de salida.
- La prueba verifica que cada tramo de texto usa `ICCBased`, que no quedan operadores RGB de relleno y que el preflight cuenta correctamente ambos operadores como CMYK.
- CI del commit `b40143eff98b7bb2eadbe0c6c5d27b47920cff48`, run [#49814535126](https://github.com/CMarcos12/desarrollo2/actions/runs/49814535126): 170/170 pruebas PASS en Node.js 18/20/22/24; veraPDF aprobó PDF/A-1b, PDF/A-2b y PDF/A-3b; preflight PDF/X estructural aprobó PDF/X-1a, PDF/X-3 y PDF/X-4; Kura 1.4.1 aceptó los tres fixtures válidos (cero hallazgos) y rechazó los tres negativos (un hallazgo cada uno).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Revalidación de CMYK texto y perfiles — 16/12/2026

- La regresión de texto enriquecido quedó validada en el HEAD `04b2b9bcead66b20b1534936950fa42acaa7a033`, run [#49816103855](https://github.com/CMarcos12/desarrollo2/actions/runs/49816103855): 170/170 pruebas PASS en Node.js 18/20/22/24.
- En esa misma ejecución: veraPDF PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b; preflight estructural PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4 PASS; Kura 1.4.1 aceptó los tres positivos sin hallazgos y rechazó los tres negativos con un hallazgo por perfil.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## ICC mBA: término de traslación afín con PCS Lab — 16/12/2026

- Se añadió una regresión que modifica el término de traslación `m[9]` de la matriz mBA y comprueba que la CLUT recibe el PCS transformado, con salida CMYK finita y normalizada.
- Prueba: `test/smoke.test.js`; commit `4915f1f883ae1adef9828eab05ecb3e76d34b5b4`.
- La ejecución CI asociada todavía no está disponible; el cambio permanece pendiente de build, suite Node.js 18/20/22/24 y preflight PDF/A/PDF/X. No se extrapolan resultados anteriores.

## PDF/X preflight: límite de ejecución externa — 16/12/2026

- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Se añadieron pruebas de integración con ejecutables de prueba que se quedan bloqueados, comprobando que ambos runners terminan el proceso y conservan el diagnóstico `ETIMEDOUT`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- También se amplió la regresión ICC mBA/PCS Lab para comprobar por separado las tres traslaciones de la matriz sobre los tres ejes de entrada a la CLUT: `test/smoke.test.js`.
- Commits de implementación y pruebas: `1f3aad68206ff9c8b5c1633bb34c363baa271119`, `61c051c9fdeb7eff7ddb7f0e28e2cf8cefc44c53`, `542c1a06e9c7350293d6c9a1a8e4ea00f9ed8433`, `01d6e0b7e7e2e14ec1cd33ccbd6110e6394fe25c`, `555cb130b4abcb896560a1106823bcea3a594ce8`.
- CI de este nuevo HEAD pendiente. No se marca el test como aprobado hasta que termine la ejecución completa.

## Verificación completa tras el endurecimiento de los runners PDF/X — 16/12/2026

- HEAD de código probado: `9788c50138f10da611c39e6fb4f6d06b09bd417e`.
- GitHub Actions run [#49867561730](https://github.com/CMarcos12/desarrollo2/actions/runs/49867561730): SUCCESS.
- Matriz Node.js 18/20/22/24: PASS. La suite incluye 190 pruebas en el runner Node 18, sin fallos.
- Preflight PDF/X estructural para X-1a, X-3 y X-4: PASS; qpdf: PASS; Kura 1.4.1: PASS en fixtures positivos y negativos.
- veraPDF PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La prueba ICC mBA con PCS Lab verifica las tres traslaciones independientes de la matriz antes de la CLUT.


## Estabilidad de la prueba de timeout Kura — 16/12/2026

- La ejecución #49868194615 detectó una carrera en la prueba de integración `Kura termina el proceso externo cuando supera el timeout configurado`: con Node.js 20, el límite de 50 ms podía finalizar el proceso de prueba antes de que el CLI simulado escribiera su primera marca de invocación. El runner productivo no fue el origen del fallo.
- Se amplió el timeout exclusivo de la prueba a 1000 ms para permitir el arranque del proceso hijo y la escritura de la marca antes de comprobar la terminación forzada. El límite real sigue siendo ejercitado y el runner conserva el diagnóstico `ETIMEDOUT`.
- Commit: `3abba3a6d89c5c556a610256abc9befd43c9eac8` (`test: make Kura timeout regression deterministic`).
- [ ] Pendiente CI completa sobre este HEAD; no se marca como validado hasta que finalice Node.js 18/20/22/24 y los preflight aplicables.


## Validación de datos en gráficos PDF — 16/12/2026

- Se corrigieron `barChart`, `pieChart`, `groupedBarChart` y `lineChart`: ahora rechazan entradas vacías, etiquetas/nombres inválidos, valores no finitos y series cuya longitud no coincide con las categorías antes de escribir operaciones PDF.
- Se añadieron regresiones en `test/smoke.test.js` para los cuatro tipos de gráfico, incluyendo `NaN`, `Infinity`, datos vacíos y series incompletas.
- Archivos fuente/pruebas: `src/document.ts`, `test/smoke.test.js`. Distribuciones ESM y CommonJS regeneradas por CI.
- Commit de implementación: `762528e344211cff999359d233f98aef6ca548ed`; commit de pruebas: `c9e8166ed5b049a6e2e06fcbc4f1e7aa896373a7`; distribución generada: `c61e63802ff80bde570fbeb3cfee2e882aae462b`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Validación semántica de gráficos de sectores — 16/12/2026

- Se endureció `pieChart`: rechaza valores negativos, conjuntos sin ningún valor positivo y sumas que desbordan el rango numérico finito. Así evita producir sectores engañosos o porcentajes degenerados.
- Se ampliaron las regresiones del test de gráficos con negativos, valores todos cero y suma desbordada.
- Archivos: `src/document.ts`, `test/smoke.test.js`; ESM/CommonJS regenerados automáticamente por CI.
- Commits: `0e52064f38c659a106c0a88d5b0a457d1faa5816`, `eb8dc640f864d6b152637afb9f0b08c6cde1abd8`; distribución `c59d57e6009cf5a2f9a89d37a8b6f54352d0d8d4`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PNG: presupuesto agregado de memoria de decodificación — 16/12/2026

- [x] Se limita a 128 MiB el pico estimado de memoria simultánea de PNG, calculado antes de concatenar IDAT e inflar datos.
- [x] El cálculo incluye IDAT concatenado, raster descomprimido, imagen reconstruida, pasada temporal Adam7 y buffers finales RGB/gris y alfa.
- [x] Añadida regresión RGBA 4000 × 3000: está dentro del límite de píxeles, pero excede el presupuesto combinado y se rechaza antes de reservar el raster. Se conserva la decodificación positiva de PNG pequeño.
- [x] CI GitHub Actions #49940353199: Node.js 18/20/22/24 PASS; veraPDF PDF/A-1b/2b/3b PASS; PDF/X estructural 1a/3/4 PASS y Kura 1.4.1 PASS (válidos findings=0, negativos findings=1).


## GIF: validación del lienzo lógico — 16/12/2026

- [x] Se rechazan descriptores cuyo rectángulo de imagen se sale del lienzo lógico GIF; ya no se aceptan mediante recorte silencioso.
- [x] Añadida regresión con desplazamiento horizontal fuera del lienzo, manteniendo los casos válidos de cuadro completo y lienzo parcial.
- [x] CI GitHub Actions #49940353199: Node.js 18/20/22/24 PASS; veraPDF PDF/A-1b/2b/3b PASS; PDF/X estructural 1a/3/4 PASS y Kura 1.4.1 PASS. La corrección del fixture LZW queda cubierta en esta ejecución.


## GIF: presupuesto de memoria y recorrido Adam7 equivalente — 16/12/2026

- [x] Límite de 24 MiB para subbloques LZW comprimidos de imagen, comprobado antes de concatenar los buffers.
- [x] Límite de 96 MiB para el pico estimado de índices, datos comprimidos, paleta y lienzo RGB/alfa antes de reservar arrays de salida.
- [x] Eliminado el array de filas proporcional a la altura del cuadro; los cuadros entrelazados se recorren directamente por las cuatro pasadas GIF.
- [x] Añadida regresión para bloque comprimido sobredimensionado y se conservan las pruebas de LZW válido, transparencia y límites del lienzo.
- [ ] CI de este HEAD pendiente.


## Texto enriquecido: cobertura de color ICC — 16/12/2026

- [x] Añadida regresión CMYK estricta que verifica los colores de fondo de texto enriquecido, relleno de glifos, falso negrita, subrayado y tachado.
- [x] Se comparan los cuatro canales CMYK con la transformación ICC esperada y se comprueba la ausencia de operadores RGB residuales.
- [ ] CI de este HEAD pendiente. La ejecución #1700 confirmó los operadores ICC de texto, pero detectó que el preflight cuenta cinco operaciones CMYK (dos rellenos y tres trazos), no solo los dos rellenos. La expectativa de la prueba se ajusta al recuento real.


## GIF: omitir extensiones sin asignaciones — 16/12/2026

- [x] Los subbloques de extensiones ignoradas se recorren directamente sobre el buffer fuente, sin crear un Buffer concatenado que luego se descartaba.
- [x] Se conservan los errores para subbloques truncados y falta de terminador; añadida regresión con extensión de comentario válida antes del primer cuadro.
- [ ] CI de este HEAD pendiente.


- [ ] La última ejecución #1700 alcanzó 199/200 pruebas: la única discrepancia fue la expectativa del contador CMYK, que incluye también los tres trazos de texto; corregida en el commit siguiente.

- [x] Ampliada la regresión de extensiones GIF para confirmar que el recorrido sin copia también rechaza subbloques de comentarios truncados.


## PNG: integridad de metadatos pHYs — 16/12/2026

- Se añadió validación estricta de longitud y unidad del chunk `pHYs`: nueve bytes exactos y unidad 0/1.
- Se añadieron regresiones para resolución métrica válida (96 dpi), unidad desconocida, chunk truncado y metadatos sin unidad; se comprueban tanto `pngInfo` como `decodePng`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PNG: metadatos de color sRGB — 16/12/2026

- [x] El chunk `sRGB` se interpreta como una fuente conocida: si no hay `iCCP`, se asocia un perfil ICC sRGB generado por el proyecto, RGB para imágenes RGB/indexadas y Gray con curva sRGB para escala de grises.
- [x] Se valida longitud e intent (0–3), duplicados y orden de `sRGB`, así como longitud, valor no nulo y orden de `gAMA`, y las ocho cromaticidades y su dominio para `cHRM`.
- [x] Se aplica la precedencia PNG: `cICP` > `iCCP` > `sRGB` > `gAMA`/`cHRM`. Se admite cICP SDR con transferencia sRGB, rango completo y matriz identidad para primarias BT.709, Display P3 y BT.2020; PQ/HLG y rango limitado permanecen explícitamente rechazados.
- [x] Las parejas `gAMA`+`cHRM` no sRGB generan perfiles ICC matriciales/TRC con adaptación Bradford a D50; el gamma de imágenes grises genera perfiles Gray.
- [x] Metadatos RGB incompletos se reportan en preflight y se rechazan en conversión CMYK estricta/PDF/X; no se asume sRGB de forma silenciosa.
- [x] Añadidas regresiones de metadatos válidos/malformados y prioridad del perfil incrustado.
- [x] CI GitHub Actions run [#49918071427](https://github.com/CMarcos12/desarrollo2/actions/runs/49918071427), commit `d9c9819e0cd66da75e1cfdab052ba3613c31e46a`: matriz Node.js 18/20/22/24 PASS (206 pruebas; 206/206 verificadas en Node 18, 20 y 22; Node 24 PASS); PDF/X estructural 1a/3/4 PASS; Kura 1.4.1 aceptó las tres fixtures válidas y rechazó las tres negativas; veraPDF PDF/A-1b/2b/3b PASS. Distribución ESM/CommonJS sincronizada por Node 24.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PNG: cICP SDR y perfiles de gama amplia — 16/12/2026

- [x] Se implementó precedencia cICP sobre iCCP/sRGB/gAMA/cHRM.
- [x] Se admiten primarias BT.709/sRGB, Display P3 y BT.2020 con transferencias gamma 2.2, gamma 2.8, lineal, BT.709 y sRGB, matriz identidad y rango completo; P3/BT.2020 generan perfiles ICC matriciales/TRC con adaptación Bradford D50.
- [x] Se generan perfiles Gray con la transferencia cICP correspondiente para imágenes monocromas.
- [x] Se añadieron pruebas de precedencia cICP sobre iCCP/sRGB, perfiles Gray, transferencias gamma 2.2/2.8, lineal y BT.709, y conversiones CMYK estrictas; PQ, rango limitado y matrices no identidad se rechazan explícitamente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## BMP V5: LCS_CALIBRATED_RGB — 16/12/2026

- [x] Se genera un perfil ICC RGB desde los nueve componentes CIEXYZ 2.30 de `bV5Endpoints` y las tres curvas gamma 16.16.
- [x] Se adapta el punto blanco a D50 mediante Bradford y se conservan curvas independientes para R/G/B.
- [x] `bV5ProfileData`/`bV5ProfileSize` se ignoran para `LCS_CALIBRATED_RGB`; siguen reservados para perfiles enlazados/incrustados.
- [x] Pruebas añadidas para conversión CMYK ICC estricta y rechazos de gamma/endpoints inválidos.
- [ ] CI del nuevo HEAD pendiente.


## GIF: validación de bits reservados del control gráfico — 16/12/2026

- [x] Se rechazan los tres bits reservados de Graphic Control Extension cuando no son cero.
- [x] Se aceptan únicamente los métodos de disposición definidos (0–3); los valores 4–7 se rechazan explícitamente.
- [x] Añadidas regresiones para los cuatro métodos válidos, los bits reservados y todos los métodos reservados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PNG: límite defensivo de chunks — 16/12/2026

- [x] Límite de 100.000 chunks por archivo, aplicado en el parser compartido antes de almacenar cada chunk.
- [x] Protege lectura de metadatos y decodificación completa sin modificar la semántica de los formatos admitidos.
- [x] Regresiones para `pngInfo` y `decodePng` con 100.000 chunks auxiliares además de IHDR.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Resultado integral de CI — tanda PNG/GIF/BMP — 17/12/2026

- [x] Ejecución [#49940353199](https://github.com/CMarcos12/desarrollo2/actions/runs/49940353199), código fuente `5ad4d4745d1f2af8dc44f99a79552fc332a63431`: compilación y suite completa PASS en Node.js 18, 20, 22 y 24.
- [x] veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS, con fixtures que incluyen texto Unicode y fuentes incrustadas.
- [x] Preflight estructural PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4 PASS; sintaxis PDF comprobada con qpdf.
- [x] Kura 1.4.1: los tres fixtures válidos aceptados con findings=0; los tres fixtures negativos rechazados con findings=1.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- [x] El HEAD actual `a3243d573a7b3ed7b964b2e27fcb1deb3a8dd5b4` añade únicamente la distribución generada `dist/png.js` y `dist/cjs/png.js` al SHA de código probado.


## ICC: conversión colorimétrica absoluta mediante mediaWhitePointTag — 17/12/2026

- [x] `toXyz(..., "absolute")` convierte PCS media-relativo a nCIEXYZ usando `wtpt / D50`.
- [x] `fromXyz(..., "absolute")` convierte nCIEXYZ a PCS media-relativo usando `D50 / wtpt`.
- [x] `ColorTransform` conecta perfiles con el factor `wtpt` origen/destino; se valida el punto blanco de ambos lados.
- [x] BPC explícita junto a `absolute` se rechaza; la configuración predeterminada absoluta sigue sin BPC.
- [x] Regresiones de fórmula, conversión directa, `wtpt` ausente/no positivo y BPC incompatible.
- [x] Corrección verificada en CI #49941348440: 219/219 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X 1a/3/4 PASS; Kura 1.4.1 aceptó fixtures válidos (findings=0) y rechazó negativos (findings=1).


## ICC absoluto: ajuste de tolerancia de regresión CLUT — 17/12/2026

- La ejecución #49941071715 detectó que la comparación del resultado interpolado de `ColorTransform` con la transformación PCS exacta exigía 1e-6, inferior a la precisión que promete la CLUT 33³.
- Se amplía a 0,002 la comparación de ColorTransform interpolada y se ajusta el cálculo esperado para usar los valores `wtpt` realmente cuantizados a 16.16 del perfil; no se modifica la fórmula de conversión ni se elimina ninguna comprobación.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

- La segunda ejecución #49941215607 confirmó la necesidad de usar el `wtpt` almacenado en 16.16 en el cálculo esperado; se corrige el fixture para comparar contra los valores efectivos del perfil y no contra los decimales previos a cuantización.


## Verificación de intención ICC absoluta — 17/12/2026

- [x] Ejecución [#49941348440](https://github.com/CMarcos12/desarrollo2/actions/runs/49941348440), código fuente `7c92432e3cb75f93daae91b7bfc63fe328331698`: 219/219 pruebas aprobadas en Node.js 18, 20, 22 y 24.
- [x] veraPDF PDF/A-1b/2b/3b PASS y preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 aceptó los tres fixtures válidos y rechazó los tres negativos.
- [x] El HEAD `fe6efc74ad0db94ecde8f80fb39f3034e278ce8a` añade únicamente distribución ESM/CommonJS y declaraciones TypeScript generadas por CI.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## ICC Gray: corrección de PCS relativo D50 — 17/12/2026

- [x] `kTRC` se interpreta como componente acromático del PCS y se convierte a XYZ usando el blanco D50.
- [x] `wtpt` se aplica al pasar entre colorimetría relativa al medio e ICC-absoluta, no como sustituto del blanco PCS en la intención relativa.
- [x] Añadidas regresiones Gray relativas y absolutas, incluida la conversión inversa.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## ICC Gray: PCS Lab y conexión acromática — 17/12/2026

- [x] `toXyz` convierte el `grayTRC` normalizado a L* y luego a XYZ D50 cuando el PCS del perfil es Lab.
- [x] `fromXyz` recupera el L* normalizado antes de invertir `grayTRC`; para PCS XYZ conserva el canal Y.
- [x] El ajuste ICC-absoluto por `wtpt` se aplica después de convertir a XYZ y se invierte antes de obtener la conexión Gray.
- [x] Añadida regresión de perfil Gray Lab con blanco de medio distinto de D50 y recorrido relativo/absoluto.
- [x] CI #49942460027: la expectativa corregida de cromaticidad D50 pasa en Node.js 18/20/22/24; 219/219 pruebas por runtime. veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X 1a/3/4 PASS; Kura 1.4.1 PASS en fixtures válidos y negativos.

- La regresión Gray Lab se ajusta para comprobar la cromaticidad D50 del eje acromático, en lugar de una igualdad XYZ=Y que no corresponde al blanco PCS.


## Verificación de perfiles ICC Gray XYZ/Lab — 17/12/2026

- [x] Ejecución [#49942460027](https://github.com/CMarcos12/desarrollo2/actions/runs/49942460027), código fuente `e9b2530cb6c987cba62b79d32895c8c923d87e49`: matriz Node.js 18/20/22/24 aprobada, 219 pruebas por runtime.
- [x] veraPDF PDF/A-1b/2b/3b PASS; PDF/X-1a/3/4 estructural PASS y Kura 1.4.1 PASS con fixtures positivos y negativos.
- [x] El HEAD `45fa661b7a880a232715dd8e6f3f4e50c265ac68` solo añade los artefactos ESM/CommonJS generados por Node 24.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## ICC BPC: punto negro CMYK de referencia — 17/12/2026

- Se corrigió la muestra de negro del dispositivo CMYK usada al preparar BPC: ahora es K-only (`[0, 0, 0, 1]`), no el extremo de tinta total del 400% (`[1, 1, 1, 1]`).
- Se añadió una regresión que intercepta la consulta PCS del perfil CMYK y verifica el extremo K-only tanto en el origen como en el destino.
- La corrección no modifica los perfiles ni los datos ICC; solo evita estimar el negro del dispositivo desde una combinación de máxima carga de tintas.
- Pendiente: CI completa en la matriz Node.js y preflight PDF/A/PDF/X/Kura. No se declara certificación normativa PDF/X.


## ICC BPC CMYK K-only — validación CI 17/12/2026

- [x] La regresión confirma que el perfil CMYK de origen y el de destino consultan el negro K-only (`[0, 0, 0, 1]`), con C/M/Y a cero.
- [x] GitHub Actions [#49949014206](https://github.com/CMarcos12/desarrollo2/actions/runs/49949014206): 222/222 pruebas PASS en Node.js 18, 20, 22 y 24.
- [x] veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- [x] Preflight estructural PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4 PASS; Kura 1.4.1 aceptó los fixtures válidos (findings=0) y rechazó los negativos (findings=1).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- [x] README actualizado con el alcance de BPC CMYK y la limitación de validación con perfiles de producción.


## ICC BPC: ejercicio con perfil de impresión FOGRA39L — 17/12/2026

- [x] `scripts/generate-pdfx-fixtures.mjs` ejecuta transformaciones RGB sRGB → CMYK FOGRA39L con BPC relativa activada y desactivada.
- [x] Se comprueban seis muestras desde negro y sombras hasta blanco: las cuatro salidas CMYK deben ser finitas y permanecer en [0,1].
- [x] La BPC produjo una diferencia máxima de 0.090212 en las muestras oscuras frente a la misma transformación sin BPC; el perfil real ejercita la LUT A2B/B2A del flujo de impresión.
- [x] GitHub Actions [#49949695795](https://github.com/CMarcos12/desarrollo2/actions/runs/49949695795): 222/222 pruebas PASS en Node.js 18/20/22/24; FOGRA39L BPC PASS; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 aceptó los tres fixtures válidos (findings=0) y rechazó los tres negativos (findings=1).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Corrección de regresiones de pruebas de gráficos — 17/12/2026

- La CI #49953641210 (run #1883), sobre el HEAD anterior, falló en Node.js 18/20/22/24 con dos errores de pruebas; la compilación TypeScript llegó a la suite de pruebas.
- El primer error provenía de la prueba de orientación horizontal: invocaba `toBuffer()` dos veces sobre el mismo `PdfDocument`, aunque el documento se consume al generarse. La prueba ahora conserva el buffer generado una sola vez.
- El segundo error buscaba la cadena ASCII `100%` directamente en el PDF, aunque el texto de las etiquetas se escribe mediante glifos codificados y mapas ToUnicode. La regresión compara ahora la salida del renderizador con `percent=true` frente a `percent=false` para barras y áreas, verificando que la opción modifica el PDF sin depender de la codificación interna.
- Commit de corrección de pruebas: `989e4530432aff1faee57622e9a24e49871ab345`.
- [ ] CI posterior a la corrección pendiente. No se atribuye aún PASS a la nueva revisión.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## CLUT ICC de alta resolución — 17/12/2026

- Ampliado el parser de CLUT ICC codificadas a 2–255 puntos por dimensión; el límite de 8 millones de muestras sigue protegiendo el consumo de memoria.
- El límite de 33 puntos de `Clut.fromFunction` se conserva para las CLUT generadas por muestreo interno; no se cambió ese límite de generación.
- Añadida cobertura de integración para un perfil ICC mft1 de escala de grises con 64 puntos en su CLUT A2B.
- Commits: `6461eae026ce921e945d48b7e0afcb1055d0425d`, `205461702c673d7ce355bcb07c96d103a8d89596`, `ad232e2e9112123cc970a5a15073fb2556305526`.
- [ ] CI de esta revisión pendiente; no se afirma todavía que la nueva prueba pase.


## ICC: CLUT mft2 de 16 bits y alta resolución — 17/12/2026

- [x] Añadida fixture de perfil Gray/Lab con CLUT A2B unidimensional de 64 puntos en formato mft2, usando muestras de 16 bits.
- [x] La prueba verifica que la conversión produce XYZ finito y conserva la luminancia PCS esperada en el punto medio.
- [ ] CI de esta nueva regresión pendiente; no se declara todavía PASS.


## ICC mft2: CLUT RGB 3D de 16 bits — 17/12/2026

- [x] Añadida prueba de integración con perfil RGB/XYZ y CLUT mft2 3D de 17 puntos por canal (4.913 celdas, 14.739 muestras de 16 bits).
- [x] La prueba comprueba el orden de canales y la interpolación tetraédrica en coordenadas no coincidentes con nodos de la rejilla, usando rampas lineales independientes R/G/B.
- [x] Añadida regresión negativa que exige rechazar un tag mft2 truncado en la tabla de salida.
- Commit: `9bc7b367874a17ea647c2175c4eb1bddf5e33ad3`.
- [ ] CI de esta revisión pendiente; no se declara todavía PASS.


## ICC mft2: cobertura multidimensional y CI — 17/12/2026

- [x] Perfil RGB/XYZ con CLUT mft2 3D de 17 puntos por canal: orden de canales y precisión de interpolación tetraédrica verificados en entradas fuera de los nodos de rejilla.
- [x] Perfil CMYK/XYZ con CLUT mft2 4D: interpolación comprobada en las cuatro dimensiones con tres salidas PCS.
- [x] Control negativo de tabla de salida truncada: el parser rechaza el tag sin leer fuera de sus límites.
- [x] GitHub Actions #49962214244: 232/232 pruebas PASS en Node.js 18/20/22/24; PDF/A-1b/2b/3b PASS con veraPDF; preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 aceptó fixtures válidos (findings=0) y rechazó los negativos (findings=1).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Regresión ICC: interpolación 4D en rejillas asimétricas — 17/12/2026

- Añadida una prueba directa de CLUT 4D con dimensiones distintas [3, 4, 5, 6] y tres canales afines independientes.
- Se verifican puntos interiores y límites de la rejilla; la prueba comprueba que la interpolación tetraédrica en las tres dimensiones internas y la interpolación lineal en la primera conservan exactamente funciones afines dentro de la tolerancia Float32.
- Commit de prueba: 0d760f0d099fd764e870ebce4e102e9fda33070f.
- [ ] CI de esta ampliación pendiente; no se marca como aprobada hasta completar la matriz Node.js 18/20/22/24 y los preflight dependientes.


## PDF/A-3: rechazo de arreglos dispersos en adjuntos — 17/12/2026

- `validateAttachments` ya no usa `Array.prototype.map` sobre la entrada pública, porque omite índices vacíos y podía dejar elementos `undefined` que fallaban tardíamente al construir el árbol `EmbeddedFiles`.
- La validación recorre todos los índices con `Array.from` y rechaza explícitamente cualquier hueco, con el índice del archivo ausente en el mensaje.
- Regresiones para arreglo vacío disperso y hueco posterior a un adjunto válido.
- Commits: fuente `d996a2ca17c50c5df98719fe0b99b8ea3e8b623c`; prueba `81318a03e551289bb567fb0a2a22b388e19e4d7c`.
- CI pendiente; no se marca como aprobado hasta ejecutar matriz y veraPDF.


## Verificación integrada de la tanda ICC y PDF/A/PDF/X — 17/12/2026

- GitHub Actions run [#50044106995](https://github.com/CMarcos12/desarrollo2/actions/runs/50044106995), ejecución #1967 sobre HEAD `488847364a9a88bdd38d366713f565d4a17dab09`: matriz Node.js 18/20/22/24 PASS.
- Node.js 24 informa 242/242 pruebas PASS (0 fallos, 0 omitidas); la matriz completa aprobó compilación TypeScript, pruebas y sincronización de `dist`.
- PDF/A-1b, PDF/A-2b y PDF/A-3b: validación veraPDF PASS.
- PDF/X-1a, PDF/X-3 y PDF/X-4: preflight estructural PASS; qpdf y Kura 1.4.1 PASS (positivos aceptados con cero hallazgos y negativos rechazados).
- Las regresiones CLUT ICC mft1/mft2 de alta resolución, mft2 RGB 3D/CMYK 4D, interpolación 4D asimétrica y validación de adjuntos PDF/A-3 están incluidas en las 242 pruebas aprobadas.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La prueba de DOCX y las pruebas unitarias no sustituyen validaciones externas de conversión/renderizado en todos los lectores; continuar ampliando fixtures y validación independiente.


## 17/12/2026 — PDF/A: OutputIntent RGB personalizado coherente con la conversión ICC

- Corregida la ruta PDF/A para que `colorManagement.rgbProfile` defina el perfil RGB de salida, se utilice en la conversión de colores/imágenes y se incruste exactamente en el `DestOutputProfile` del OutputIntent. Antes, el conversor podía escribir valores RGB calculados para un perfil personalizado mientras declaraba sRGB como condición de salida.
- El perfil RGB personalizado ahora se acepta incluso cuando el documento PDF/A no necesita un perfil CMYK de origen; sRGB sigue siendo el comportamiento predeterminado.
- Las rutas de colores vectoriales, alternativas Separation/DeviceN y conversiones de imagen RGB/CMYK se alinean con el perfil RGB de salida; las conversiones RGB personalizadas no se omiten por coincidencia del nombre descriptivo.
- Añadida regresión con un perfil RGB de prueba cuyo TRC rojo es lineal. Verifica para PDF/A-1b, PDF/A-2b y PDF/A-3b que el OutputIntent contiene los bytes ICC seleccionados y que los operadores RGB de los vectores se transforman al espacio de salida.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Fuentes y pruebas: `src/document.ts`, `test/smoke.test.js`; distribución ESM/CommonJS regenerada por CI en `095ebb246e4e25238cad124f6f38bd7161f9177a`.


## 17/12/2026 — PDF/A: conversión de imágenes RGB sin perfil al OutputIntent personalizado

- Ampliada la conversión ICC PDF/A para que PNG/GIF/BMP y JPEG RGB sin perfil ICC se interpreten como sRGB y se conviertan al perfil RGB personalizado de salida, en lugar de conservar sus valores sRGB bajo un OutputIntent distinto.
- La decisión de conversión evita reprocesar imágenes que ya están etiquetadas exactamente con el perfil de salida; se compara el contenido ICC, no su descripción.
- Añadida regresión de imagen PNG RGB sin perfil con un perfil de salida cuyo TRC rojo es lineal. Se inspeccionan los bytes raster reales del XObject PDF y se comprueba que los canales G/B permanecen estables.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Distribución ESM/CommonJS regenerada por CI en `f2bb1473fd259397bd7de2bee502c112800f8894`.


## 17/12/2026 — Validación temprana de opciones ICC CMYK

- `colorManagement.intent` y `blackPointCompensation` se validan aunque todavía no se haya configurado un perfil ICC CMYK de destino; se rechazan intenciones desconocidas, tipos incorrectos y BPC activada junto con intención absoluta.
- Un perfil RGB configurado se analiza y valida como RGB incluso si falta el perfil CMYK de destino y la conversión posterior usaría el modo de compatibilidad. Antes, ciertos parámetros inválidos podían quedar ignorados por el retorno temprano de la configuración.
- Regresión añadida para opciones inválidas y para un perfil ICC de espacio incorrecto sin perfil CMYK de destino.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Distribución ESM/CommonJS regenerada por CI en `575bb5fb220bc044c9a9910a95e1af48195dcde7`.


## 17/12/2026 — JPEG grayscale: coherencia entre canales y ColorSpace PDF

- Corregido el XObject JPEG de un canal sin perfil ICC: antes se declaraba `/ColorSpace /DeviceRGB` aunque se conservaba el flujo DCT original de escala de grises (un canal). Ahora se conserva como `/DeviceGray` cuando no se ejecuta una transformación ICC Gray→RGB real.
- Cuando existe un perfil ICC Gray que se transforma a RGB, el recurso continúa declarando DeviceRGB; la ruta CMYK conserva su tratamiento de conversión correspondiente.
- Regresión con JPEG decodificable de un canal: verifica componentes de origen, diccionario PDF, ausencia de DeviceRGB, DeviceGray y conservación exacta del flujo DCT.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Archivos: `src/document.ts`, `test/smoke.test.js`. Commit de código/prueba `99c7dcd39cd7d309b1005bf18e5a4e399e006916`.


## 17/12/2026 — PDF/A: conversión ICC de alternativos CMYK de tintas planas

- Se añadió una regresión que genera PDF/A-2b con un perfil RGB de salida personalizado y un perfil CMYK de origen explícito.
- El color alternativo CMYK de una tinta plana `Separation` se transforma primero desde el perfil CMYK declarado hacia el RGB de salida. La prueba calcula la transformación con `ColorTransform` y compara los tres componentes serializados en el extremo `/C1` de la función de tinta del PDF, teniendo en cuenta la cuantización de tres decimales del escritor PDF.
- Esta cobertura verifica los valores de la función de color del PDF, no solo el nombre del espacio de color alternativo.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Archivos: `test/smoke.test.js`. Commit de prueba `f7082b20be4429b4904cadfd3ea0d681a1a47958`.


## 17/12/2026 — DeviceN: alternativos CMYK y función ICC en PDF/A

- Nueva regresión de integración para PDF/A-2b con perfil CMYK de origen explícito y perfil RGB de salida personalizado.
- La prueba calcula la conversión ICC de dos colorantes CMYK independientes y compara los tres componentes de cada extremo /C1 de sus espacios /Separation serializados.
- También inspecciona el stream real de la función /FunctionType 4 del espacio /DeviceN y exige que sus seis coeficientes (dos tintas × tres canales RGB) coincidan con los valores ICC convertidos. Se comprueban tanto /Colorants como la función que combina los tintes.
- Commit de prueba final: a4bd303d290c3eb62adcbabb673823e97e256e2d.
- CI [#50056697509](https://github.com/CMarcos12/desarrollo2/actions/runs/50056697509): 248/248 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 y Kura 1.4.1 PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- PR #5 continúa abierto y en borrador; no se fusionó ni se modificó main.


## 17/12/2026 — Preflight PDF/A: CMYK sin perfil de origen

- Corregido un punto ciego del informe: los colores vectoriales CMYK y los alternativos CMYK de `Separation`/`DeviceN` podían convertirse mediante el fallback CMYK→RGB sin perfil ICC de origen, pero el preflight no lo comunicaba.
- El conversor mantiene el fallback de compatibilidad para no romper documentos existentes, pero `report()` ahora emite una advertencia explícita y recomienda `colorManagement.cmykProfile`.
- Con un perfil CMYK de origen válido, la conversión usa `ColorTransform` CMYK→RGB y la advertencia no aparece.
- Regresión añadida para colores de proceso, tintas planas `Separation` y `DeviceN`, comparando el caso sin perfil y el caso perfilado.
- Commit funcional: `9ea9fa07e07efc718e718eb584510ca195f90ea8`; commit de regresión: `62343c9b65a65316f3a276ef9a4570ed41544bb7`; distribución ESM/CommonJS regenerada por CI en `f7dd05284f99eb5b2ba3c0ce1045d304ab61dda2`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## 17/12/2026 — TAC de tintas planas: separar cobertura real de alternativos de previsualización

- Corregido el cálculo de `maxVectorTac` en salida CMYK: al registrar un `Separation` o `DeviceN`, los alternativos CMYK describen la previsualización del colorante y no son los canales de tinta que se imprimen como separaciones.
- `cmykOf()` ahora permite convertir esos alternativos sin incorporarlos al máximo TAC. El preflight sigue midiendo el valor de tinta emitido (`tint` para `Separation` y suma de `tints` para `DeviceN`), evitando falsos avisos por alternativos de previsualización con cobertura CMYK elevada.
- Regresiones añadidas con alternativos 400 % y tintes reales 25 % y 60 % + 55 %; el informe debe devolver 25 % y 115 %, respectivamente.
- Commits de código y prueba: `ce368884b7d2e6f078c63ca8c5c90f87e1629a4c` y `a542ca06593d16decb36c4c6d4350ce77e99f6fe`; distribución ESM/CommonJS actualizada automáticamente en `d7b41de886a433b43836e268809dfa5d9c52bc87`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## 17/12/2026 — TAC de imágenes con transparencia

- El preflight de imágenes CMYK ahora excluye píxeles con alfa exactamente 0 al calcular `images[].tac`. El color oculto de un píxel completamente transparente no se imprime y no debe elevar el máximo de cobertura.
- Los píxeles parcialmente transparentes se mantienen en el cálculo conservador: su contribución final depende del fondo y del espacio de mezcla, por lo que no se presenta como una simulación exacta de aplanado.
- Añadidas regresiones con un píxel negro totalmente transparente junto a un píxel blanco visible y con una imagen completamente transparente.
- Commits de código y prueba: `466170919287d82a7923380f596cabd3b0365e65` y `699bd2102187c4a823229c8a96df45bf864b74f2`. Validación CI pendiente al momento de esta anotación.


## Regresión adicional de TAC con alfa parcial — 17/12/2026

- Se amplía la cobertura del preflight CMYK para comprobar que un píxel negro con alfa parcial conserva su TAC conservador completo mientras el PDF mantiene la máscara suave.
- La prueba compara el mismo píxel con alfa 128 y alfa 255; ambos deben informar el mismo TAC y el caso parcial debe conservar `hasAlpha=true`.
- Esta comprobación complementa los casos de alfa 0, que se excluyen, y de imágenes totalmente transparentes, cuyo TAC es 0.
- Validación CI pendiente para el nuevo caso.


## ICC — punto blanco obligatorio en perfiles matrix/TRC — 17/12/2026

- El parser ahora rechaza perfiles ICC GRAY que declaran `kTRC` sin `wtpt`, requisito del modelo de perfil de escala de grises.
- Se añadió una regresión positiva con `kTRC` y `wtpt` D50 y otra negativa sin el punto blanco.
- La misma regla se aplica a perfiles RGB matrix/TRC: los seis tags de matriz/curvas ya no se consideran completos si falta `wtpt`. Los perfiles RGB LUT-only no se alteran.
- CI pendiente; no se declara validación hasta completar la matriz Node y los validadores externos.

- La cobertura también incluye RGB matrix/TRC: una matriz invertible con las seis etiquetas de color y sin `wtpt` se rechaza; al incluir el punto blanco D50 se acepta.


## 17/12/2026 — Regresiones negativas para wtpt RGB matrix/TRC

- Se añadieron controles específicos para el contenido del punto blanco de perfiles RGB matrix/TRC: firma de tipo incorrecta, bytes reservados distintos de cero y componentes XYZ cero o negativos.
- La prueba utiliza perfiles ICC sintéticos con matriz RGB invertible y punto blanco válido como base, alterando únicamente el payload wtpt para aislar cada condición.
- README y CHANGELOG documentan el alcance. Pendiente de ejecución de CI sobre el nuevo commit.


## 17/12/2026 — Regresiones negativas para wtpt GRAY matrix/TRC

- Se añadieron cuatro casos negativos para el contenido de wtpt en perfiles GRAY/kTRC: tipo incorrecto, bytes reservados no nulos, XYZ cero y XYZ negativo.
- La prueba modifica exclusivamente el bloque wtpt de un perfil sintético GRAY válido, manteniendo aislada la condición que se verifica.
- README y CHANGELOG actualizados. CI de esta nueva revisión pendiente.


## 17/12/2026 — Regresión de monotonicidad en LUT mft1

- Se incorporó una fixture ICC RGB con A2B0/mft1, curvas de entrada/salida de 256 muestras y CLUT 2×2×2.
- La prueba ejecuta la conversión válida y verifica que una caída entre muestras de la curva de entrada sea rechazada al materializar la LUT.
- README y CHANGELOG actualizados; CI pendiente.


## 17/12/2026 — Cobertura LUT mft2

- Se añadió una fixture ICC RGB A2B0/mft2 con muestras de 16 bits y CLUT 2×2×2.
- Se cubren ejecución válida, monotonicidad de tablas, número mínimo de muestras y bytes reservados.
- CI pendiente.


## 17/12/2026 — CLUT mAB

- Se añadió cobertura positiva y negativa para la CLUT de una transformación ICC mAB RGB A2B.
- Se validan las dimensiones no utilizadas, bytes reservados y precisión admitida.
- CI pendiente.


## 17/12/2026 — Corrección de prueba mft2

- CI de `134116a` detectó un error en el desplazamiento de la mutación de prueba: afectaba a canales distintos y no creaba una curva descendente.
- Se corrigió para alterar dos muestras consecutivas del mismo canal. No se modificó el parser ni se debilitó ninguna validación.
- Nueva CI pendiente.


## ICC mBA/B2A — offsets fuera de límites — 17/12/2026

- Ampliada la regresión del recorrido inverso PCS → dispositivo con perfiles mBA: se prueban offsets alineados que apuntan a una cabecera CLUT incompleta y a una curva B sin espacio suficiente dentro del tag.
- Ambos perfiles malformados deben rechazarse al ejecutar `fromXyz()`; no se cambia ni se relaja el parser.
- La verificación CI de este commit queda pendiente hasta completar la matriz Node.js 18/20/22/24 y los preflight externos.


## ICC mBA/B2A — aplicación de curvas A de salida — 17/12/2026

- Añadida una regresión numérica positiva sobre una transformación B2A CMYK: altera únicamente la curva A del cuarto canal a gamma 2.0 y comprueba que ese canal se eleva al cuadrado después de la CLUT, mientras los otros tres canales permanecen invariantes.
- La prueba verifica el orden de procesamiento de la curva A de salida sin modificar el parser ni aceptar perfiles malformados.
- CI pendiente para la nueva revisión.


## ICC mBA/B2A — interpolación CMYK de CLUT 3D — 17/12/2026

- Añadida una regresión de conversión inversa PCS XYZ → CMYK con una CLUT 2×2×2 no constante y cuatro canales de salida deliberadamente distintos.
- La prueba comprueba numéricamente la interpolación independiente de C, M, Y y K, la conservación de cuatro canales y la normalización/finitez de la salida.
- La ejecución CI del nuevo HEAD queda pendiente; no se anticipa su resultado.


## Corrección de regresión PCS XYZ16 y prueba PDF/X con mBA/B2A — 17/12/2026

- La ejecución CI del commit anterior detectó que la nueva prueba de CLUT B2A esperaba XYZ en escala 0–1 sin aplicar la codificación PCS XYZ16 del ICC. Se corrigió la expectativa para usar el factor 32768/65535; no se modificó ni relajó el parser.
- Se añadió una prueba de integración que construye un perfil de salida CMYK PDF/X válido con B2A0 de tipo mBA, genera un PDF/X-4 con un vector RGB y compara los cuatro canales serializados contra el resultado de ColorTransform.
- La nueva CI debe confirmar la corrección y la integración antes de considerar cerrada esta tanda.


## CI #2025 — regresión de punto blanco ICC RGB — 17/12/2026

- HEAD de la rama y del PR #5: `b8e97738ddf8f60fd322620dfa49ffd82d675f30`.
- GitHub Actions [#50067908060](https://github.com/CMarcos12/desarrollo2/actions/runs/50067908060): SUCCESS.
- Matriz de compilación y pruebas Node.js 18, 20, 22 y 24: PASS.
- Preflight estructural PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: PASS; qpdf y contraste Kura: PASS.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Alcance de esta tanda: controles negativos del punto blanco `wtpt` para perfiles ICC RGB matrix/TRC. Se mantiene el rechazo de firmas incorrectas, bytes reservados no nulos y componentes XYZ no positivos; los casos válidos D50 permanecen aceptados.


## Controles negativos PDF/A — 17/12/2026

- Se amplió `scripts/generate-pdfa-fixtures.mjs` para crear un negativo por perfil (PDF/A-1b, PDF/A-2b y PDF/A-3b), sustituyendo la clave Catalog `/OutputIntents` por una clave desconocida de igual longitud. El contenido, XMP y resto de objetos permanecen intactos.
- `.github/workflows/verify-pdf.yml` valida los positivos con veraPDF y exige que cada negativo sea rechazado específicamente con código 1; los informes positivos y negativos se conservan como artefactos.
- Estado: verificado en CI #2029 y #2034. Los tres negativos PDF/A fueron rechazados por veraPDF y los positivos aceptados.


## BMP — rechazo de cabeceras DIB ambiguas — 17/12/2026

- `src/bmp.ts` limita el parser a los layouts Windows con offsets implementados y conocidos: 40, 52, 56, 108 y 124 bytes.
- Se rechazan cabeceras de tamaño desconocido antes de leer máscaras RGB/alpha, evitando interpretar bytes de cabecera o píxeles como máscaras.
- `test/smoke.test.js` incorpora diez tamaños inválidos (41, 51, 53, 55, 57, 64, 107, 109, 123 y 125) y conserva controles positivos de BITMAPINFOHEADER 40 y BITMAPV3 56.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## BMP V4 — gestión de color calibrado — 17/12/2026

- `src/bmp.ts` ahora procesa `LCS_CALIBRATED_RGB` en BITMAPV4HEADER (108 bytes) además de BITMAPV5HEADER (124 bytes), utilizando endpoints CIEXYZ 2.30 con signo y gamma 16.16 por canal.
- V4/V5 sRGB y Windows default se reconocen explícitamente. V4 rechaza `PROFILE_LINKED`/`PROFILE_EMBEDDED` porque carece de offsets de perfil; V5 conserva la extracción ICC existente.
- `test/smoke.test.js` comprueba V4 calibrado, sRGB y rechazo de perfiles vinculados/incrustados.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

- README.md, ESTADO.md y CHANGELOG.md consolidados en el commit `01e8479897817aa7d6976f2b1e2c05b1487a13b9` tras revisar el resultado completo de CI #2034.


## ICC — integridad de caché multicanal — 17/12/2026

- `src/icc-profile.ts`: sustituida la clave de caché Float64 empaquetada por hash FNV-1a de 32 bits como selector de ranura y comparación byte a byte de la tupla completa de entrada. Las colisiones del hash no pueden devolver un color incorrecto.
- `test/icc-clut.test.js`: prueba de regresión de siete canales que demuestra la pérdida de precisión de la clave Float64 anterior y exige resultados distintos para las tuplas que solo difieren en el último canal.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## PDF/A — precisión ICC de Separation y DeviceN — 17/12/2026

- `src/document.ts`: nuevo camino `rgbUnitOfCmyk()` para mantener resultados RGB continuos del transform CMYK→RGB. Se usa al construir los alternativos RGB de Separation y DeviceN, sin redondeo intermedio a 8 bits.
- `test/smoke.test.js`: prueba con CLUT mft1 CMYK de cuatro dimensiones no uniforme; verifica que el extremo C1 de Separation contiene el resultado ICC interpolado serializado a precisión PDF, además de actualizar las expectativas DeviceN/Separation para no exigir la cuantización antigua.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- HEAD de código y distribución: `e3bde6ffcc85edb5c8a856623644ad693cd63052`.


## PNG — cICP de rango limitado — 17/12/2026

- `src/icc.ts`: las curvas TRC generadas para cICP aceptan un indicador de rango; en rango limitado, expanden la señal normalizada de 16–235 a 0–1 antes de aplicar la EOTF declarada. Se conserva el camino de curva identidad compacta para transferencia lineal en rango completo.
- `src/png.ts`: `full_range_flag` admite 0 y 1. Los perfiles canónicos sRGB solo se reutilizan para rango completo; el rango limitado obtiene una TRC específica para evitar interpretar niveles de vídeo como rango completo.
- `test/smoke.test.js`: regresiones RGB gamma 2.2, RGB sRGB y Gray para negro nominal, blanco nominal y nivel medio; se mantienen controles negativos para valores de bandera y matriz inválidos.
- Alcance deliberado: PQ, HLG y matrices YCbCr siguen sin soporte; no se simulan mediante una TRC SDR.
- Estado: código, pruebas y documentación publicados en la rama. CI del nuevo HEAD pendiente; no se atribuye PASS hasta completar Node.js 18/20/22/24, veraPDF y preflight PDF/X/Kura.


## ICC — cobertura de fallback B2A por intención — 17/12/2026

- `test/icc-mft2-b2a.test.js`: se amplió la regresión del perfil CMYK mft2 B2A0 para comprobar perceptual, relativa, saturación y absoluta cuando solo está disponible B2A0.
- Se verifica que cada intención devuelve cuatro canales CMYK finitos, normalizados y coherentes con la CLUT no separable; el caso absoluto usa el white point D50 del fixture.
- Código de prueba publicado en `72ec11b9bf8858db393bee86bb500d8c229349fa`.
- CI del nuevo commit pendiente; no se declara PASS hasta completar la matriz y los preflights aplicables.


## Corrección de fixture ICC B2A0 — 17/12/2026

- La CI #2107 encontró que la nueva prueba de intención absoluta usaba un perfil sintético sin el tag obligatorio `wtpt`. La transformación absoluta falló correctamente con ese perfil incompleto; no fue un fallo de la interpolación mft2.
- Se corrigió el fixture incorporando un tag `mediaWhitePointTag` XYZ D50 válido y actualizando la tabla de tags ICC. Código: `fe3fbcaf7f35746567529090ec07731db5950a0b`.
- La ejecución anterior quedó en rojo por ese defecto del fixture (277/278 pruebas); la corrección requiere una CI nueva antes de declarar el caso aprobado.


## PDF/X — imagen RGB convertida mediante mft2 B2A — 17/12/2026

- `test/smoke.test.js` añade una prueba de integración que inserta un PNG RGB con perfil sRGB en PDF/X-4 usando un OutputIntent CMYK cuyo `B2A0` es una LUT `mft2` tridimensional no separable.
- La prueba calcula la salida esperada con `ColorTransform`, extrae el stream de imagen CMYK del PDF y compara los cuatro bytes emitidos; también comprueba que la imagen está marcada como convertida y que el OutputIntent PDF/X permanece presente.
- Código: `6a5c8c1e380a2e77cd332c451aefeff87a334602`. CI del nuevo HEAD pendiente.

## Resultado CI #2108 — fixture B2A0 — 17/12/2026

- Node.js 18/20/22/24: PASS tras añadir `wtpt` XYZ D50 al perfil sintético de prueba.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Corrección de la integración raster PDF/X — 17/12/2026

- La primera CI de la prueba PNG (`#2112`) expuso que la expectativa confundía el informe de imagen y el espacio ICCBased usado por el perfil genérico CMYK con la serialización correcta PDF/X.
- En PDF/X, la imagen se emite como `DeviceCMYK` y sus valores convertidos se interpretan bajo el OutputIntent CMYK; el informe la presenta como `CMYK`. La prueba ahora verifica explícitamente ese contrato, mantiene `converted=true`, extrae el stream y compara sus cuatro canales con la transformación `mft2 B2A` esperada.
- Corrección de prueba: `cd61f169296dbe98f72c5a7e3cd1398c359d527e`. Nueva CI pendiente; la prueba no se declara aprobada hasta que termine.


## PDF/X-4 — PNG RGBA con conversión ICC y soft mask — 17/12/2026

- test/smoke.test.js añade un segundo caso de integración con PNG RGBA: verifica la conversión RGB→CMYK mediante mft2 B2A, la conservación del alpha en un XObject /SMask independiente y los bytes exactos de ambos streams.
- El caso comprueba converted=true, hasAlpha=true, el OutputIntent PDF/X-4 y que la máscara conserva el valor de alpha de origen sin contaminar los cuatro canales CMYK.
- Commit: adce7fc7bc46ac4b47c4ac9a9ff8a96e32ae7b2e. CI pendiente.


## Transparencia raster según perfil PDF/X — 17/12/2026

- Se amplió la regresión RGBA con la misma imagen PNG y el mismo OutputIntent mft2 B2A en los tres perfiles: PDF/X-4 conserva alpha en /SMask; PDF/X-1a y PDF/X-3 aplanan contra blanco y no emiten máscara.
- Para X-1a/X-3 se compara el stream CMYK real contra la transformación ICC del píxel ya compuesto sobre blanco, verificando el orden correcto: flatten primero, conversión CMYK después.
- Prueba publicada en 097d9b51a19ce6556d57c66380b32c83dc8ef75a. CI pendiente.


## PNG Gray → CMYK PDF/X mediante mft2 B2A — 17/12/2026

- Se amplió la prueba de integración raster para incluir PNG de escala de grises con perfil ICC Gray incrustado.
- La salida se compara byte a byte con ColorTransform(Gray ICC → CMYK OutputIntent mft2 B2A), verificando que el motor no omite el perfil Gray ni usa una conversión RGB aproximada.
- Commit: 03a6b07bd8ecb21639de1989946abb03eb616fc6. CI pendiente.


## Resultado CI #2118 — integración raster y transparencia PDF/X — 17/12/2026

- Node.js 18/20/22/24: PASS; Node.js 22 reportó 280/280 pruebas aprobadas para el HEAD de esa ejecución.
- Preflight estructural PDF/X-1a/X-3/X-4: PASS.
- veraPDF PDF/A-1b/2b/3b: PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La ejecución #2118 valida RGB/RGBA mft2 B2A y el tratamiento de transparencia: soft mask en PDF/X-4 y aplanado sobre blanco en PDF/X-1a/X-3. La prueba adicional de PNG Gray se incorporó después y requiere su propia CI.


## Resultado CI #2120 y ampliación JPEG CMYK — 17/12/2026

- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Se añadió una integración JPEG CMYK real: decodifica una imagen Adobe YCCK/CMYK con perfil ICC de origen APP2, transforma los canales decodificados al OutputIntent CMYK cuyo B2A0 es mft2 y compara los bytes DeviceCMYK del XObject PDF/X-4 contra ColorTransform.
- La prueba verifica además el informe converted=true y la presencia del OutputIntent. Commit de código: 469ca047a4c9ea8979159c607eeac04053b1f8ca. CI de esta nueva prueba pendiente.


## JPEG CMYK ICC en los tres perfiles PDF/X — 17/12/2026

- La nueva integración JPEG se amplió para ejecutar la misma imagen Adobe YCCK/CMYK con perfil ICC APP2 de origen y OutputIntent mft2 B2A en PDF/X-1a, PDF/X-3 y PDF/X-4.
- En cada perfil se comparan los bytes DeviceCMYK del XObject contra ColorTransform y se comprueba converted=true y la presencia del OutputIntent GTS_PDFX. La prueba no implica que se haya certificado normativamente el documento.
- Commit de cobertura cruzada: 2f91eba4ba2d61a347a605e87f1ce961464d13dd. CI pendiente.


## Corrección de fixture JPEG ICC APP2 — 17/12/2026

- La primera CI de la prueba JPEG detectó que el fixture escribía literalmente los dos caracteres `\\0` en vez del terminador NUL obligatorio del identificador `ICC_PROFILE` en APP2. El parser rechazó correctamente ese marcador malformado antes de convertir los píxeles.
- Se corrigió el literal del fixture; no se modificó el parser JPEG ni el pipeline ICC. Commit: 424ed94f9ae535019b015ac4db6a5c238a43bdfe. La nueva CI debe confirmar la corrección.


## JPEG Gray con ICC hacia CMYK en PDF/X — 17/12/2026

- Se añadió una prueba de integración que incrusta un JPEG grayscale con perfil ICC Gray APP2, decodifica su canal y verifica la conversión ICC Gray→CMYK mediante el OutputIntent CMYK con LUT mft2 B2A.
- La prueba compara los bytes reales DeviceCMYK del XObject con ColorTransform y comprueba el OutputIntent en PDF/X-1a, PDF/X-3 y PDF/X-4. El fixture APP2 utiliza el identificador ICC_PROFILE terminado en NUL.
- Commit de prueba: `a2f5a472c472724208e18b923f6af9b3d368ac05`. CI pendiente.


## JPEG — rechazo de identificadores ICC APP2 truncados — 17/12/2026

- El parser JPEG ahora reconoce prefijos parciales de `ICC_PROFILE` en APP2 y los rechaza como metadatos ICC malformados, incluso cuando el segmento termina antes del byte NUL. Evita que una firma ICC truncada se ignore silenciosamente y que el JPEG continúe como si no tuviera perfil.
- Añadida regresión negativa para cada prefijo truncado de la firma, además de conservar las pruebas de identificador completo, NUL ausente, fragmentos fuera de orden, duplicados, secuencias incompletas y conversión ICC.
- Commits: `b28ce0405eb5f866259a30e80d6a182d6214a4bf` (parser) y `d79fa4edec91fa4d6e538f8112839a71dc44bce8` (pruebas).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Resultado CI #2140 — endurecimiento de metadatos JPEG — 17/12/2026

- HEAD verificado: `777d4320a463dd001bcb744e01fb6502f462b742` (`test(jpeg): preserve valid JFIF RGB thumbnails`). La rama `work/continue-pdf-library` conserva el PR #5 abierto.
- GitHub Actions [#50108092546](https://github.com/CMarcos12/desarrollo2/actions/runs/50108092546): Node.js 18/20/22/24 PASS; Node.js 22 ejecutó 286/286 pruebas (0 fallos).
- Preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4: PASS.
- Kura 1.4.1: aceptó los tres fixtures positivos con cero hallazgos y rechazó los tres negativos con un hallazgo cada uno. Es una comprobación cruzada, no certificación normativa independiente.
- veraPDF PDF/A-1b/2b/3b: PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La CI #2131 falló en una prueba JPEG RGB ICC porque el fixture contenía un APP2 ICC truncado/inconsistente al coexistir con metadatos JFIF. La tanda posterior endureció los límites APP0 JFIF, añadió regresiones de metadatos malformados y preservó miniaturas JFIF RGB válidas; el HEAD actual supera la matriz y los preflights anteriores.


## JPEG — validación del final del flujo antes de DCTDecode — 17/12/2026

- `src/jpeg.ts`: nueva función `validateJpegEnd` que localiza el primer SOS por límites de segmentos y recorre los datos de imagen hasta un EOI real. Respeta FF00, RST0–RST7 y segmentos intermedios (incluidos DHT/SOS de JPEG progresivo); ignora secuencias FF D9 que solo aparezcan dentro de payloads APP.
- `src/document.ts`: valida el final del JPEG antes de conservarlo como XObject `/DCTDecode`, evitando que streams truncados entren al PDF por la ruta que no ejecuta el decodificador raster.
- Regresiones en `test/smoke.test.js`: JPEG sin EOI, EOI ausente tras FF final, stuffing, restart markers, segmentos entre scans, payload APP con bytes FF D9 y rechazo desde `PdfDocument.image`. Los fixtures CMYK directos ahora incluyen un scan/EOI completo.
- CI [#50110207565](https://github.com/CMarcos12/desarrollo2/actions/runs/50110207565), HEAD de código `9ff89085b5c412ff6268740aabe5833ca7a2067f`: Node.js 18/20/22/24 PASS; 288/288 pruebas en cada matriz. Preflight estructural PDF/X-1a/3/4 PASS; Kura PASS; veraPDF PDF/A-1b/2b/3b PASS (positivos aceptados y negativos sin OutputIntent rechazados).
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Revisión ICC — PCS Lab de 16 bits

Se corrigió el factor de escala de a*/b* en `mAB`/`mBA` v4. El test de integración verifica ambos sentidos de transformación contra un valor PCS Lab conocido. La nueva ejecución de CI debe validar el cambio antes de considerarlo cerrado.


### Ajuste ICC PCS Lab

La revisión de CI detectó que la primera corrección había dejado el factor 256 en la rama Lab de 8 bits y 255 en la rama Lab de 16 bits de la codificación B2A. Se corrigió el reparto: Lab 8-bit = 255; Lab v4 16-bit = 256. La prueba mAB/mBA cubre ahora el camino completo y usa tolerancia apropiada para la conversión numérica XYZ/Lab.


## Resultado de CI #2168 — PCS Lab ICC mAB/mBA — 17/12/2026

- Run [#50120083420](https://github.com/CMarcos12/desarrollo2/actions/runs/50120083420), sobre el HEAD de código `f6ee80003effad26ad4ebfdc1d5af4703c824b05`: matriz de compilación y pruebas Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4 PASS; veraPDF PDF/A-1b/2b/3b PASS.
- La regresión mAB/mBA valida la codificación PCS Lab v4 de 16 bits (a*/b* con escala 256), manteniendo Lab de 8 bits en escala 255 y la codificación heredada mft Lab16.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- El workflow generó la distribución ESM/CommonJS en el commit posterior `f1cc386b8571211f3f54a111caeb2846304d4f11`; el PR #5 continúa abierto, en borrador y sin fusionar.


## 17/12/2026 — Alternativos RGB de tintas planas PDF/A

- Corregida la función de tintado `/Separation`: en PDF/A el extremo `C0` del alternativo RGB ahora es blanco (`[1 1 1]`), que representa ausencia de tinta; el extremo `C1` conserva el resultado RGB calculado mediante ICC.
- Los alternativos CMYK mantienen `C0=[0 0 0 0]`, que representa ausencia de tintas de proceso en ese espacio.
- La regresión existente de Separation CMYK→RGB verifica el endpoint ICC y ahora exige el extremo RGB correcto. Esta corrección no cambia la gestión de perfiles ni declara validación PDF/A hasta completar CI.


## Validación de tinta plana RGB PDF/A — CI #2173 — 17/12/2026

- Corregido el extremo cero de las funciones `/Separation` con alternativo RGB: `C0=[1 1 1]` (papel blanco/sin tinta); `C1` sigue siendo el color alternativo ICC. Para alternativos CMYK se conserva `C0=[0 0 0 0]`.
- CI [#50122227992](https://github.com/CMarcos12/desarrollo2/actions/runs/50122227992), código `b072eb632247ce1e7e035297329c90048a4ed5f5`: Node.js 18/20/22/24 PASS, 290/290 tests por matriz; preflight estructural PDF/X-1a/3/4 PASS; veraPDF PDF/A-1b/2b/3b PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- CI generó la distribución ESM/CommonJS en el commit `23eca1170bbec4a6ff639c6f49729e99ac6460a9`; PR #5 permanece abierto, en borrador y sin fusionar.

## 17/12/2026 — función de mezcla DeviceN

- `src/document.ts`: sustituida la suma lineal anterior por una combinación multiplicativa de alternativos. En RGB, cada colorante atenúa la reflectancia restante; en CMYK, las coberturas se combinan como `1 − producto(1 − tinta × alternativo)`.
- La función `/FunctionType 4` conserva los tintes de entrada en la pila y usa exclusivamente operadores del subconjunto de calculadora PDF: `copy`, `exch`, `mul`, `sub`, `roll` y `pop`. No usa arrays PostScript ni operadores no admitidos como `get`/`astore`.
- Extremos esperados: todos los tintes a cero producen blanco RGB o cero CMYK; un único colorante al 100 % devuelve su alternativo; las mezclas permanecen en el rango declarado.
- `test/smoke.test.js`: evaluador de regresión para dos colorantes RGB, mezclas parciales y ocho colorantes CMYK; el extremo CMYK sin tinta quedó cubierto en la CI #2188.
- Alcance: modelo determinista de mezcla de alternativos, no simulación espectral ni garantía de reproducción física de tintas. La precisión depende de los alternativos declarados y los perfiles ICC.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.

## Resultado CI #2188 — mezcla DeviceN — 17/12/2026

- Run [#50125103413](https://github.com/CMarcos12/desarrollo2/actions/runs/50125103413), con el código de mezcla `c1bd522546728c1416f12d65f3b422119b334615` y la regresión CMYK de cero tinta `08bdc74a6113efd3dec583ba13b729c992e587fb`: Node.js 18/20/22/24 PASS; 290/290 pruebas por matriz.
- veraPDF PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS.
- Preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4: PASS; Kura cruzado: PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La validación cubre el generador y los fixtures del workflow; el modelo DeviceN sigue siendo una mezcla determinista de alternativos y no una simulación espectral.


## Tanda 17/12/2026 — identidad ICC CMYK en imágenes

- Implementado: omisión segura de la transformación A2B/B2A cuando el ICC CMYK de origen coincide byte a byte con el ICC CMYK de salida. No se modifica la ruta de conversión entre perfiles distintos.
- Regresión añadida: JPEG Adobe YCCK con ICC incrustado igual al OutputIntent PDF/X-4; inspección de los bytes reales del stream DeviceCMYK.
- Commits de esta tanda: código `0703989bacac0c6eaba7b3671ddc0d96ca08e1b9`; prueba `e9420f21d23417910cbf2e4d3fee0133253b8759`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


### Corrección CI — fixture ICC APP2 de identidad CMYK

- La ejecución #2196 falló únicamente en la nueva prueba añadida: el fixture usaba `ICC_PROFILE\\0` literal en lugar de `ICC_PROFILE\0` (NUL real). Las otras 290 pruebas pasaron en Node.js 18/20/22/24.
- Corregido el fixture en `f480370266268b6a13113e27a0e3dfe3e92b3638`; el parser JPEG actuó correctamente y no se modificó.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


### Regresión de identidad ICC CMYK — ajuste del comportamiento esperado

- La CI #2196 confirmó 290 pruebas PASS y una falla en el fixture APP2 (NUL mal codificado). La corrección `f480370266268b6a13113e27a0e3dfe3e92b3638` arregla el identificador.
- La prueba se refinó en `c97663abc39ac48e221f73470ef929825580e001`: perfiles idénticos deben conservar el JPEG DCT original, reportar `converted=false` y mantener `/DeviceCMYK` bajo el OutputIntent PDF/X; no se debe exigir que el stream PDF contenga píxeles decodificados sin compresión.
- Estado: prueba corregida y publicada; nueva CI pendiente.


### Regresión de passthrough CMYK ICC — matriz PDF/X

- La prueba de perfiles CMYK idénticos ahora cubre PDF/X-1a, PDF/X-3 y PDF/X-4. Comprueba en cada perfil que el JPEG DCT se incrusta sin modificación, `converted=false`, `/DeviceCMYK` y OutputIntent PDF/X.
- Commit: `4f4b1cebce87628434ff5692a3c56007f779ecb6`.
- Validación CI de esta ampliación pendiente. No se declara PASS hasta finalizar la ejecución asociada al HEAD.


### Identidad de perfiles ICC byte a byte — 17/12/2026

- Implementado en `src/icc-profile.ts`: `ColorTransform` ya no depende exclusivamente de que origen y destino compartan la misma instancia. Compara el contenido ICC, por lo que dos perfiles parseados independientemente pero idénticos se tratan como una transformación identidad exacta.
- Prueba añadida en `test/smoke.test.js`: objetos ICC distintos con bytes iguales deben preservar sin desviación muestras RGB continuas y un conjunto de píxeles de 8 bits, incluso con BPC relativa activada.
- Commits: motor `2881c581b869c324ac4af8fea28fd445c3d5d63a`; regresión `d2fc326393b516fbb1ebdd34718037e391beccdb`; changelog `fda9c5b5631a408a399f73a78e4ef40e2445562f`.
- Estado: implementado; validación CI pendiente. No se afirma todavía que la nueva regresión haya pasado.


### Corrección de regresión BPC en identidad ICC — 17/12/2026

- La ejecución CI `50128898642` detectó que el atajo de identidad byte a byte omitía la inicialización BPC. Falló la prueba `ICC BPC: CMYK source and destination black use the K-only endpoint`; 291/292 pruebas pasaron en cada matriz Node 18/20/22/24.
- Corregido en `src/icc-profile.ts`: los puntos negros se calculan antes del retorno temprano por identidad, conservando la sonda CMYK K-only y el passthrough exacto.
- Commit correctivo: `2518c6529d7edbc4d07c4cb2863cf487a843d305`. La CI posterior debe confirmar el arreglo; no se declara todavía aprobado.


## ICC — comparación de identidad sin copias

- Implementado: comparación byte a byte entre snapshots privados ICC mediante `IccProfile.isByteIdenticalTo()`; `ColorTransform` deja de clonar ambos perfiles a través del getter defensivo `buf`.
- Pruebas añadidas/actualizadas: perfiles parseados independientemente con bytes iguales y distintos.
- Estado de validación: CI pendiente para el HEAD resultante; no se marca como probado ni validado externamente.


## ICC — cobertura de interpolación tetraédrica 3D — 17/12/2026

- Prueba añadida en test/icc-clut.test.js: CLUT 3D anisotrópica 3×4×5, dos canales de salida, funciones afines y las seis regiones tetraédricas.
- Se comprueban además los extremos del dominio y una muestra interior.
- Clasificación: cobertura de regresión añadida; algoritmo existente sin cambios.
- Commit de prueba: eb78a85129921a0727261824c393adb3b241f850.
- Validación: pendiente de la CI del HEAD actualizado. No se declara aprobada hasta que termine.

- Segunda regresión ICC 3D: datos no lineales en los vértices de una CLUT anisotrópica; referencia independiente calculada con los cuatro vértices y pesos baricéntricos de cada una de las seis regiones. Cubre errores de selección de vértices que no detectaría una función afín. Commit: 411df582f0a40b94334a8835425b4f275931645f. CI pendiente.


## Corrección del fixture CLUT no lineal — 17/12/2026

- Diagnóstico confirmado en CI #2218: la prueba nueva generaba un canal con valores superiores a 1, fuera del dominio normalizado ICC. La validación existente rechazó correctamente el fixture.
- Corregido el dato de prueba multiplicando por 0.5 la segunda función no lineal; la referencia baricéntrica independiente y los seis tetraedros se mantienen.
- Commit: `38971a450cc5693d2bf507913f0f7ab804f9d04c`.
- Estado: fixture corregido; validación CI del HEAD resultante pendiente. No se declara aprobada la regresión hasta completar la matriz.


## Conversión CMYK entre perfiles ICC independientes — 17/12/2026

- Añadida prueba `test/icc-mft2-b2a.test.js`: perfil CMYK de origen con A2B0 mft2 de cuatro dimensiones y perfil CMYK de destino distinto con B2A0 mft2 de tres dimensiones.
- La prueba contrasta los cuatro canales CMYK contra una referencia independiente calculada desde las funciones sintéticas de ambos perfiles; BPC se desactiva para aislar el trayecto A2B→PCS→B2A.
- Estado: cobertura añadida; no se ha cambiado el algoritmo de producción. No se ejecutó localmente en esta sesión; CI pendiente.
- Commits: `d8b6466987d9253da827558f81b2810663c0c618`, `af5daab7e4de9bfd742662b4eb0b3229e069fa3c`.


### Conversión CMYK entre perfiles por buffer — 17/12/2026

- Añadida regresión de `ColorTransform.convertBytes()` sobre dos perfiles CMYK ICC sintéticos distintos: A2B0 mft2 de cuatro dimensiones en origen y B2A0 mft2 de tres dimensiones en destino.
- Se comprueba una secuencia de píxeles CMYK, una muestra repetida (caché), la longitud del buffer y los cuatro canales cuantizados contra `convertColor()`.
- Estado: cobertura añadida; no se modifica producción. BPC se desactiva para aislar el trayecto A2B→PCS→B2A y la cuantización del buffer. CI pendiente.
- Commits: prueba `64ab65b0c0e87180349325e73b46f546e3323378`; CHANGELOG `b8d38436b21197550aa35a0498deaff30397cf6d`.


### Oráculo independiente para CMYK convertBytes — 17/12/2026

- Reforzada la regresión de buffer CMYK: los cuatro canales de cada píxel se calculan desde las ecuaciones de referencia A2B0→PCS→B2A0 y se comparan tras cuantización a 8 bits. Ya no se utiliza `convertColor()` como oráculo de la propia conversión por bytes.
- También se verifica que el buffer de entrada no sea modificado.
- Estado: test reforzado; pendiente CI del HEAD. Sin cambios en código de producción.
- Commits: prueba `e4390fb66d375f04544c18c8ddccfc4814e8523d`; CHANGELOG `1b145ca41030d3ad0e3aac9ed824c2f647b75241`.


### Tolerancia de cuantización CMYK — 17/12/2026

- Oráculo matemático independiente de `convertBytes()` con tolerancia máxima de 1 nivel de 8 bits para el redondeo de mft2/CLUT. La entrada sigue verificándose como inmutable.
- Estado: test actualizado; CI pendiente. Commit de prueba `c4a937f10897d91b09f4dbe6ca2640d33e59463e`, CHANGELOG `20081c6b6fa5f0cf1aba841a73975079321a5504`.
\n\n## ICC — cobertura BPC CMYK entre perfiles LUT — 17/12/2026\n\n- Añadida prueba con perfiles CMYK diferentes, ambos con A2B0 para estimar el negro K-only; el destino añade B2A0 para generar cuatro canales CMYK.\n- La referencia independiente aplica neutralización Lab de los extremos negros y la fórmula BPC PCS antes de la transformación B2A.\n- Estado: cobertura implementada; sin cambios de producción. CI pendiente para Node.js 18/20/22/24.\n- Commit de prueba: `f48ad8f416946dc135495bceb65f5c8369a7d855`.\n\n\n### Corrección del fixture de perfiles CMYK para BPC\n\n- La CI inicial detectó un solapamiento entre el registro `wtpt` y el primer payload de LUT en el perfil sintético; el parser ICC rechazó correctamente el tag fuera de límites.\n- Ajustada la reserva de la tabla para incluir todos los registros A2B0, B2A0 y wtpt antes de los datos.\n- Commit: `201ba29d0342db8e5134f4eea57d5e2baddad7a3`. Validación de la corrección pendiente.\n

### Oráculo independiente BPC CMYK: escala XYZ PCS ICC

- La primera comparación numérica falló por una diferencia aproximada de 0,0021. Se rastreó hasta la codificación XYZ PCS 1.15 de las LUT mft2; el oráculo trataba erróneamente los valores codificados como XYZ sin escala.
- El test ahora decodifica/recodifica la escala ICC antes y después de la transformación BPC. Se conservó la tolerancia original; no se cambió producción.
- Commit: `fbdea09ae302f1a37d0b406845001df34679fc6f`. CI pendiente.


### CMYK BPC en convertBytes()

- Se agregó cobertura por buffer de píxeles con perfiles CMYK diferentes y BPC relativa activada. El oráculo independiente usa la escala XYZ PCS ICC 1.15 y calcula cada uno de los cuatro canales esperados.
- Se verifican muestras repetidas (caché), orden y longitud CMYK, y que el buffer original permanezca intacto. La tolerancia máxima es 2 niveles de 8 bits para cuantización/interpolación.
- Estado: prueba implementada; CI pendiente. Commit `5d69a18d25b0c2f2e2ce3caef8f27d46b8f4ea09`.


## Regresión de colisión de caché ICC por buffer — 17/12/2026

- Añadida una prueba CMYK `convertBytes()` con dos píxeles distintos que producen deliberadamente el mismo slot del hash FNV-1a de la caché directa de 1024 entradas.
- La prueba verifica que la comparación de la tupla completa evita reutilizar la salida de otro píxel y contrasta los cuatro canales contra una referencia A2B0→PCS→B2A0 independiente.
- No se modificó producción: el test protege el comportamiento anticolisión ya implementado.
- Commit: `a9751ef7063bb06bcd464ab19b64c0077dac3912`. Validación CI pendiente.


## ICC — límites de asignación CLUT mAB/mBA — 17/12/2026

- Añadida cobertura negativa para CLUT 3D 255×255×255 de 16 bits en A2B0 y B2A0.
- La prueba verifica el rechazo por superar 8.000.000 de muestras antes de crear el buffer de salida, protegiendo el parser frente a perfiles ICC hostiles que intenten forzar asignaciones excesivas.
- No se modificó producción; la validación de esta regresión queda pendiente de CI.


### Seguimiento de la regresión CLUT oversized — 17/12/2026

- La prueba quedó ajustada para escribir la firma correcta en cada dirección: `mAB ` en A2B0 y `mBA ` en B2A0.
- Commit final de la regresión: `c9db2ffe088241474cf72db77ca9272f83c66a0f`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- No hay todavía una ejecución de CI asociada al nuevo commit de prueba; su validación queda pendiente y no se declara aprobada.


## ICC — prevalidación de rangos CLUT mAB/mBA — 17/12/2026

- Refactor de readClutData: clutSampleSize() centraliza la validación de dimensiones, canales, precisión, cantidad de muestras y tamaño en bytes.
- En readMabba(), el parser ahora calcula el rango de CLUT y lo incorpora a la comprobación de solapamientos antes de decodificar/reservar el buffer Float32Array. Esto evita asignaciones grandes para perfiles cuyo bloque CLUT ya es estructuralmente inválido por solapamiento.
- Regresiones adicionales para dimensiones CLUT no utilizadas y bytes reservados, en A2B0 y B2A0.
- Commits de implementación y cobertura: e5ba0e9, 5f83192. CI pendiente.


## Validación CI — prevalidación CLUT ICC — 17/12/2026

- Checkout de trabajo verificado: `24f125cd9df155f168f1024f6a2494ed0fb08184`, con `src/icc-profile.ts`, regresiones nuevas y `dist/icc-profile.js` + `dist/cjs/icc-profile.js` sincronizados.
- Node.js 18, 20 y 22: 310/310 PASS, 0 FAIL. Node.js 24: build y pruebas PASS.
- PDF/A-1b, PDF/A-2b y PDF/A-3b: veraPDF PASS.
- PDF/X-1a, PDF/X-3 y PDF/X-4: preflight estructural y cross-check Kura PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Run: https://github.com/CMarcos12/desarrollo2/actions/runs/50154047878 (evento asociado a `fc7df5f`; los jobs de build/test hicieron checkout de la rama actualizada `24f125c`).


## Serialización PDF: validación Latin-1 sin asignaciones intermedias

- `PdfWriter.set()` y `PdfWriter.addStream()` recorren los caracteres por índice al validar Latin-1, sin construir un array temporal mediante `split("")`.
- Esto evita amplificar el consumo de memoria al serializar fragmentos de diccionario u objetos PDF grandes; se mantiene el rechazo de caracteres fuera de Latin-1.
- Añadida una regresión con un fragmento Latin-1 válido de 512 KiB.
- Validación de CI pendiente.


## Serialización Unicode PDF: reducción de copias temporales — 17/12/2026

- `src/pdf.ts`: `pdfText()` conserva la validación de sustitutos UTF-16 y ahora construye directamente el resultado UTF-16BE en un único buffer, evitando buffers temporales de UTF-16LE, intercambio de bytes y concatenación.
- `test/smoke.test.js`: regresión de texto largo con caracteres Latin-1, BMP y suplementarios; comprueba BOM, longitud y primer code unit.
- README y CHANGELOG actualizados. No se modifica la distribución generada: el workflow de Node 24 la recompila y publica desde el HEAD actualizado.
- Estado: implementación y regresión publicadas; CI Node.js 18/20/22/24 pendiente. Sin validación externa adicional aplicable a esta optimización.


### Corrección de regresión Unicode — 17/12/2026

- CI #50164780135 detectó un error exclusivamente en la nueva aserción: comparaba seis caracteres del literal hexadecimal con un prefijo de cuatro. La serialización sí generó BOM UTF-16BE; la expectativa estaba mal dimensionada.
- Corregida la prueba para verificar el prefijo `<feff` sin asumir una longitud incorrecta. La longitud total y el primer code unit continúan comprobándose por separado.
- Nueva ejecución de matriz CI pendiente; no se atribuye PASS hasta que GitHub complete el workflow.


## PNG indexado: longitud mínima de tRNS — 17/12/2026

- Corregida la validación de transparencia PNG indexada: el chunk `tRNS` debe contener al menos un byte y no puede superar el número de entradas de `PLTE`.
- Antes, un `tRNS` vacío con paleta válida pasaba el preflight y se interpretaba como si la imagen no tuviera transparencia, aunque el chunk presente era inválido según PNG.
- Añadida una regresión con `tRNS` de longitud cero; se conserva el caso válido con una entrada y el control de longitud máxima.
- Estado: implementación y test publicados; CI pendiente. No se declara validado hasta completar Node.js 18/20/22/24.


## PNG metadata-only validation: tRNS — 17/12/2026

- Se trasladó la validación estructural de longitudes del chunk `tRNS` al lector común de chunks, que comparten `pngInfo` y `decodePng`.
- Antes, `pngInfo` podía aceptar PNG malformados con transparencia truncada o vacía porque la comprobación solo se ejecutaba durante la decodificación de píxeles.
- Se añadieron regresiones metadata-only para escala de grises, RGB e indexado (vacío y mayor que la paleta).
- La corrección está publicada; CI pendiente.


## PNG metadata-only validation: PLTE requerido — 17/12/2026

- El lector común de chunks ahora exige que los PNG de tipo indexado incluyan `PLTE`, también durante `pngInfo` sin decodificación de píxeles.
- Antes, la inspección metadata-only podía informar dimensiones de una imagen indexada sin tabla de paleta, aunque `decodePng` ya la rechazaba.
- Añadida una regresión que comprueba el rechazo desde `pngInfo`.
- CI pendiente para este commit.


## Ajuste de regresión tRNS — 17/12/2026

- La primera matriz de CI para la validación común detectó una expectativa de texto desactualizada en un test previo: la validación se ejecutaba correctamente antes de `decodePng`, pero el test solo esperaba el mensaje antiguo de esa capa.
- Se unificó el mensaje para mantener el diagnóstico específico de `tRNS` y que las pruebas de decodificación y metadata-only comprueben la misma condición.
- No fue un fallo de parsing; se corrige la expectativa observable y se repite la matriz completa.


## Corrección del análisis de scans JPEG — 17/12/2026

- La CI #2312 detectó que el validador de cierre JPEG exigía erróneamente que cada byte del scan comenzara con `FF`; los datos de entropía son bytes arbitrarios y solo `FF` introduce marcadores.
- Se reescribió el recorrido para alternar entre segmentos y datos de entropía, respetando `FF00`, RSTn, TEM, segmentos entre scans progresivos y SOS posteriores; EOI debe cerrar el buffer exactamente.
- `jpegInfo()` ahora rechaza bytes ajenos entre segmentos previos al primer SOS en vez de saltarlos.
- La CI anterior falló en 15 pruebas derivadas de esa confusión; la nueva matriz debe validar tanto JPEG legítimos como los controles negativos de corrupción.


### Resultado de verificación CI #2313 — 17/12/2026

- Commit funcional: `bf64f24365d03b476980e51df56bd841a11852b3`; distribución ESM/CommonJS regenerada por el workflow en `8bc67070ba0b09d50e22dade2e76fb7f90b0673b`.
- Node.js 18/20/22/24: todos los jobs de compilación y pruebas PASS. La matriz volvió a aceptar las rutas JPEG con ICC, CMYK/YCCK, PDF/X y los fixtures reales de DOCX que habían fallado por el parser anterior.
- veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b positivos PASS; los tres fixtures negativos sin OutputIntent fueron rechazados como se esperaba.
- PDF/X: comprobación de sintaxis y preflight estructural PASS para X-1a, X-3 y X-4. Kura 1.4.1 aceptó los tres positivos con cero hallazgos y rechazó los tres negativos con un hallazgo por perfil.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- Run: https://github.com/CMarcos12/desarrollo2/actions/runs/50172817263 — conclusión `success`.


## Verificación adicional de HEAD — 17/12/2026

- HEAD inspeccionado: `83f3160e09699f55c52808c3616e8e7c37cf95c4` (`docs: record successful JPEG and PDF verification`).
- PR #5 permanece abierto y en borrador; base `main`, head `work/continue-pdf-library`. No se modificó ni fusionó `main`.
- GitHub Actions run [#50173261919](https://github.com/CMarcos12/desarrollo2/actions/runs/50173261919): matriz Node.js 18/20/22/24 PASS; veraPDF PDF/A-1b/2b/3b PASS; qpdf/sintaxis y preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Correcciones de validación de imágenes — 17/12/2026

- **BMP V5:** `src/bmp.ts` ahora rechaza `bV5Reserved` distinto de cero, conforme a BITMAPV5HEADER. Regresión añadida en `test/smoke.test.js`.
- **GIF:** `src/gif.ts` ahora rechaza los bits reservados 4–3 del Image Descriptor cuando no son cero, conforme al formato GIF89a. Regresión añadida en `test/smoke.test.js`.
- Código y pruebas confirmados en HEAD `b0f3f08c7c8bed04487ca5f3047daa85b974b030`.
- **Verificación pendiente:** no se ejecutó la suite local en este entorno. GitHub Actions para los commits de esta tanda debe completar antes de marcar estas regresiones como PASS.


- Commit de integración de esta tanda: BMP V5 `bV5Reserved` y GIF89a Image Descriptor reserved bits. Código y regresiones presentes conjuntamente en la rama; se solicita CI sobre el HEAD consolidado para validar ambos cambios en la matriz completa.

## DeviceN: coherencia del color alternativo — 17/12/2026

- Corregida la combinación CMYK usada para previsualizar tintas DeviceN: ahora aplica reflectancia multiplicativa `1 - product(1 - tint × cobertura)`, en concordancia con la función de tintes PDF FunctionType 4 que se serializa.
- La suma lineal anterior podía sobrestimar canales solapados y producir un color RGB de previsualización distinto del alternativo PDF.
- Añadidas regresiones numéricas para coberturas parciales, tintes cero y superposición completa. La confirmación queda pendiente de CI Node.js 18/20/22/24.

- Corrección de integración: se reutiliza la importación existente de `toCmyk` en `smoke.test.js`; la primera ejecución CI detectó la declaración duplicada antes de ejecutar ese archivo. Nueva CI pendiente.


## Cabecera ICC: fecha de creación — 17/12/2026

- El parser ICC valida ahora los seis campos de `dateTimeNumber`: año, mes, día (incluidos años bisiestos gregorianos), hora, minuto y segundo.
- Se rechazan fechas imposibles antes de consumir las etiquetas del perfil; se conserva una regresión positiva para el 29 de febrero de un año bisiesto y negativas para campos fuera de rango y fechas de calendario inexistentes.
- El cambio está publicado en la rama de trabajo; queda sujeto a la matriz CI Node.js 18/20/22/24 y a los perfiles ICC reales usados por las pruebas.


## Ajuste de fixtures ICC sintéticos — 17/12/2026

- La primera CI de la validación de fecha ICC detectó perfiles sintéticos construidos en archivos de prueba independientes que todavía dejaban `dateTimeNumber` en cero.
- Se corrigieron los generadores de `icc-clut.test.js`, `icc-inverse.test.js`, `icc-mft2-4d.test.js` y `icc-mft2-b2a.test.js` para emitir una fecha válida, sin relajar la validación de producción.
- La ejecución posterior sobre el HEAD actualizado debe confirmar el conjunto completo; la CI anterior falló por fixtures, no por los cálculos LUT evaluados en esos casos.


## Cobertura de todos los fixtures ICC — 17/12/2026

- La siguiente matriz detectó generadores ICC adicionales en suites independientes y un índice de campo equivocado en el test de hora/minuto/segundo.
- Se añadieron fechas válidas a los perfiles sintéticos de `icc-mft2.test.js` y `icc-pdfx-class.test.js`; las suites CLUT, inversión TRC y mft2 4D/B2A ya recibieron la misma corrección.
- Se corrigieron los índices de los campos de hora, minuto y segundo en el test de fecha, manteniendo los controles de calendario y año bisiesto.
- La validación de producción permanece estricta; la CI del commit actual debe confirmar las siete suites y la matriz completa.


## Corrección de pruebas dateTimeNumber — 17/12/2026

- La CI de Node 18 detectó que dos vectores negativos asignaban 13 al campo día y no al mes; se reemplazó la prueba por vectores explícitos de seis campos y casos gregorianos de 1900/2000.
- El parser no necesitó cambios: el fallo estaba en la construcción de la prueba. La nueva CI debe confirmar las fechas inválidas y los años bisiestos válidos.


## Validación de clase de perfil ICC — 17/12/2026

- El parser ICC ahora acepta únicamente las siete firmas de clase definidas por ICC. Rechaza valores desconocidos en el campo de clase de la cabecera antes de exponer el perfil a la gestión de color.
- Se añadió una regresión con una clase válida de monitor y valores arbitrarios que deben rechazarse.
- Esta comprobación valida la firma de clase; no certifica por sí sola que cualquier combinación de clase, espacio de color, PCS y etiquetas sea un perfil apto para PDF/A o PDF/X.


## 17/12/2026 — BMP: campos reservados de BITMAPFILEHEADER

- **Implementado:** `src/bmp.ts` rechaza `bfReserved1` y `bfReserved2` distintos de cero.
- **Pruebas agregadas:** `test/smoke.test.js` verifica por separado ambos offsets con un fixture BMP V5 válido.
- **Estado de validación:** pendiente de GitHub Actions en Node.js 18/20/22/24. No se marca como aprobado hasta completar la CI.
- **Alcance:** endurecimiento del lector BMP; no cambia el comportamiento de imágenes conformes ni constituye una validación externa de PDF/A o PDF/X.


## 17/12/2026 — Integridad de paletas BMP

- **Implementado:** validación de `biClrImportant` frente al número efectivo de entradas en BMP indexados de 1/4/8 bits.
- **Pruebas agregadas:** rechazo de valor superior, aceptación de valor igual y cero.
- **Estado:** pendiente de CI Node.js 18/20/22/24 en el HEAD nuevo. No se marca como aprobado antes del resultado.
- **Alcance:** validación de cabecera BMP; no equivale a conformidad PDF/A o PDF/X.


---

## Sincronización de distribución y CI verificada — 17/12/2026

- HEAD inspeccionado: `91fc88793c39c590d0cff521be5d217e098a76b9`. El único commit posterior a `63989d883fcee61579a825de9321049c6523a7e1` modifica `dist/bmp.js` y `dist/cjs/bmp.js` para sincronizar la distribución compilada; no introduce cambios adicionales en `src/` ni en las pruebas.
- GitHub Actions run [#50182710323](https://github.com/CMarcos12/desarrollo2/actions/runs/50182710323) (#2341), sobre el commit padre, completó correctamente los cuatro jobs de build/test Node.js 18, 20, 22 y 24; también terminaron PASS el preflight PDF/X estructural, qpdf, Kura 1.4.1 y veraPDF PDF/A-1b/2b/3b.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La ejecución posterior [#50182730153](https://github.com/CMarcos12/desarrollo2/actions/runs/50182730153) (#2342), disparada por la sincronización de `dist`, terminó con `action_required` y no creó jobs; no es un fallo de pruebas ni un PASS. Requiere aprobación de ejecución en GitHub Actions.
- Se conserva el PR #5 abierto y en borrador. No se modifica `main`, no se fusiona el PR y no se atribuye validación nueva al commit de distribución hasta que la ejecución pendiente pueda autorizarse.


## Tintas planas: previsualización según cobertura — 18/12/2026

- `toRgb()` y `toCmyk()` ahora aplican el `tint` de `SpotColor` a cada canal CMYK alternativo. La previsualización ya no representa una tinta parcial como cobertura completa; tint cero se representa como sustrato sin imprimir.
- Se revalidan objetos `SpotColor` estructuralmente construidos por consumidores JS antes de convertirlos, evitando tintes NaN/fuera de rango y alternativos incompletos.
- Regresiones añadidas para tintes 0, 0.5, escalado CMYK/RGB y objetos falsificados.
- Commits de código/prueba: `24d8b5c` y `2d5be41`.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## Verificación completa de tintas planas — 18/12/2026

- GitHub Actions [#50190875089](https://github.com/CMarcos12/desarrollo2/actions/runs/50190875089), sobre HEAD `bcb729ff4c89f8fffd0dcc2b058d3a36a4d9792f`, terminó `success`.
- Build y pruebas JavaScript: PASS en Node.js 18, 20, 22 y 24.
- PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS con veraPDF.
- PDF/X-1a, PDF/X-3 y PDF/X-4: PASS en sintaxis/preflight estructural, qpdf y contraste Kura 1.4.1. Esto no constituye certificación ISO 15930.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- La verificación cubre la corrección de previsualización de tintas planas y sus regresiones. No equivale a completar el producto ni a validar todas las combinaciones posibles de perfiles ICC.


## Optimización de comparaciones ICC — 18/12/2026

- Las rutas de conversión de imágenes en `src/document.ts` comparan ahora perfiles mediante `IccProfile.isByteIdenticalTo()` en lugar de obtener copias completas con `buf` para cada comparación.
- Se actualizaron `dist/document.js` y `dist/cjs/document.js` para mantener sincronizadas las distribuciones ESM y CommonJS.
- La comparación conserva semántica byte a byte; el getter público `buf` sigue devolviendo una copia defensiva.
- CI #50191341749 terminó `success` sobre el HEAD anterior (`30a6956b9606f2f455c7b2e0ad8f6f172c522fed`); no valida todavía esta optimización. La nueva ejecución disparada por estos commits debe completar antes de marcar el cambio como verificado.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## 18/12/2026 — Endurecimiento del comparador de perfiles ICC

- **Implementado:** isByteIdenticalTo() valida el buffer privado de ambos operandos antes de comparar byte a byte; devuelve false para valores nulos, prototipos falsificados o receptores sin snapshot, sin crear copias temporales.
- **Pruebas agregadas:** mutación del buffer fuente, mutación del getter defensivo buf, igualdad persistente de snapshots y valores/instancias falsificadas.
- **Distribución:** sincronizadas dist/icc-profile.js y dist/cjs/icc-profile.js con TypeScript.
- **Validación previa:** GitHub Actions #50192171223 terminó success sobre el HEAD anterior 121f1b565a9788bfa0e459331f14cc200e66d1b9; esa ejecución no cubre esta nueva regresión.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## 18/12/2026 — Validación estructural de campos extra ZIP

- El lector ZIP valida ahora el encuadre TLV de los campos extra tanto del directorio central como de cada cabecera local antes de ignorar sus contenidos.
- Rechaza encabezados de campo incompletos y longitudes que exceden el área declarada; mantiene la compatibilidad con campos extra opacos bien formados.
- Se añadieron regresiones para campo extra válido, encabezado truncado, payload fuera de límites y corrupción exclusiva de la cabecera local.
- La validación de esta revisión queda pendiente de GitHub Actions; no se atribuyen resultados de commits anteriores a este cambio.


## 18/12/2026 — Compatibilidad con nombres ZIP CP437

- El lector interpreta los nombres de entradas sin el bit UTF-8 mediante CP437, la codificación heredada definida por ZIP, en lugar de rechazarlos cuando contienen bytes no ASCII.
- Los nombres con el bit UTF-8 continúan sujetos a validación estricta y nunca recurren a CP437 como fallback.
- Se añadieron pruebas para un nombre CP437 con byte no ASCII y para bytes inválidos cuando el indicador UTF-8 está activado.
- La validación de este cambio queda pendiente de CI sobre el commit exacto.


## 18/12/2026 — Corrección de prueba CP437

- La CI del commit `a2c11b7` detectó una expectativa de fixture incorrecta: el nombre `a.txt` mutado en su primer byte debe decodificarse como `é.txt`.
- Corregidos tanto el nombre esperado como la llamada de lectura. No se alteró la implementación CP437.
- Nueva validación CI pendiente; el run anterior terminó con 330/331 pruebas y no se considera aprobación de esta revisión.


## 18/12/2026 — Nombres Unicode ZIP (Info-ZIP 0x7075)

- Implementado el reconocimiento de Unicode Path en ambas cabeceras ZIP, condicionado a versión 1 y CRC-32 coincidente con los bytes del nombre original.
- Las versiones desconocidas y los CRC no coincidentes mantienen el nombre ZIP base; UTF-8 inválido con CRC coincidente y campos duplicados se rechazan.
- El nombre Unicode se somete a las mismas validaciones de rutas que los nombres UTF-8/CP437.
- Se añadieron cuatro regresiones. CI pendiente; la corrección de expectativa CP437 está en `fca3104`.

## 18/12/2026 — Regresión de versión ICC en BCD

- Se añadieron pruebas explícitas para los dos dígitos BCD del byte de versión ICC: acepta nibbles decimales y rechaza nibbles fuera de BCD.
- Se comprueba además que los bytes reservados 10–11 de la cabecera de versión permanezcan en cero.
- No se modifica la lógica de producción: esta tanda cierra una brecha de cobertura sobre validaciones ya implementadas.
- Validación de esta regresión: pendiente de GitHub Actions sobre el commit de prueba y los commits documentales posteriores.

## 18/12/2026 — Cobertura negativa del directorio ICC

- Se añadieron regresiones para firmas duplicadas y no imprimibles, offsets dentro del directorio, offsets desalineados, payloads fuera del perfil, tamaños inferiores a la firma de tipo y directorios truncados/excesivos.
- Las pruebas usan perfiles sintéticos mínimos y verifican el rechazo específico de cada estructura malformada.
- La implementación de producción no se modificó en esta tanda; se amplía la cobertura de seguridad del parser existente.
- Validación de CI pendiente sobre el nuevo commit de pruebas.

## 18/12/2026 — Prueba integral de perfil ICC de salida PDF/X

- Se incorporó un perfil CMYK de salida sintético completo con los seis LUT A2B/B2A, tags mluc de descripción y copyright, punto blanco y LUT de gamut.
- La prueba confirma que la validación PDF/X recorre las tres intenciones (perceptual, relativa y saturación), no solo la presencia de las etiquetas.
- Se agregaron casos negativos para canales incompatibles en A2B2 y para un tag gamt que no devuelve exactamente un indicador.
- No se modificó producción: se amplía la verificación integral de la ruta de aceptación de perfiles de salida.
- La validación de esta tanda queda pendiente de CI sobre el commit de pruebas y sus commits documentales.

## 18/12/2026 — Corrección del fixture de gamut PDF/X

- CI #2410 detectó que el caso negativo del tag gamt alteraba el número de canales de un LUT mft2 sin ampliar su payload, por lo que el parser lo rechazaba antes por truncamiento.
- Se corrigió el fixture para construir desde el inicio una tabla mft2 estructuralmente completa de tres canales de entrada y dos de salida. Así, la prueba alcanza la validación semántica específica de gamt.
- No se debilitó ni cambió el parser de producción; el fallo era de la prueba, no de la lógica ICC.
- Nueva ejecución de CI pendiente sobre el commit corregido.

## 18/12/2026 — Registros mluc en perfiles de salida PDF/X

- Se añadieron casos negativos sobre alineación de offsets UTF-16 y pares surrogate incompletos en los registros mluc de descripción/copyright.
- Las pruebas pasan por la validación integral del perfil de salida PDF/X y verifican errores específicos, no solo el rechazo genérico del perfil.
- No se modificó el parser de producción: se protege con regresiones la validación existente de cadenas multilingües.
- La ejecución CI del fixture de gamut corregido y de estas nuevas pruebas sigue pendiente.

## 18/12/2026 — Serialización segura de nombres Separation/DeviceN

- Se añadió una regresión de integración con nombres de tintas que contienen espacios, delimitadores PDF (#, /, paréntesis) y caracteres UTF-8 no ASCII.
- La prueba comprueba la codificación por bytes #XX tanto en Separation como en los nombres de colorantes DeviceN, y que el nombre original no se inserta como sintaxis PDF sin escapar.
- No se modificó la implementación: el test fija el comportamiento correcto de la codificación ya existente.
- CI para este nuevo caso pendiente.

## 18/12/2026 — Selección de idioma en descripciones ICC mluc

- `IccProfile.description()` ahora prefiere el registro `en-US` cuando el tag `desc` contiene varios idiomas, en vez de devolver siempre el primer registro.
- Si no existe `en-US`, conserva el primer idioma declarado como alternativa estable.
- Se añadieron pruebas con registros `fr-FR`, `en-US`, `de-DE` y con un perfil sin `en-US`.

- Se ajustó la regresión de nombres de colorantes: el documento de prueba usa el perfil PDF convencional, por lo que el espacio alternativo Separation correcto es DeviceCMYK (DeviceRGB corresponde al caso PDF/A). La corrección alinea la expectativa con la configuración ejercitada, sin cambiar el serializador.

## 18/12/2026 — Fallback de idioma en descripciones ICC mluc

- La lectura de descripciones `mluc` prioriza `en-US`; si no está disponible, ahora selecciona el primer registro en inglés (por ejemplo, `en-GB`) antes de recurrir al primer idioma declarado.
- Se amplió la prueba de perfiles multilingües para cubrir `en-US`, fallback `en-GB` y fallback al primer registro cuando no hay inglés.
- La matriz CI de esta ampliación está pendiente.


## 18/12/2026 — Regresión de coordenadas ICC dispersas en ambas direcciones

- Se amplió la cobertura de `IccProfile.toXyz()` y `IccProfile.fromXyz()` con arrays dispersos, slots ausentes, `undefined`, valores no finitos, longitudes incorrectas y entradas `Float64Array`.
- Se mantienen casos positivos con coordenadas XYZ y valores de dispositivo válidos; los tests verifican el rechazo antes de ejecutar las transformaciones.
- No se modificó el algoritmo de color: la tanda protege los límites de entrada ya implementados contra huecos de arrays que `Array.prototype.some()` puede omitir.
- CI pendiente sobre el HEAD actualizado.


## 18/12/2026 — Validación ASCII de descripciones ICC v2

- `IccProfile.description()` ahora rechaza `descType` cuyo texto contiene bytes fuera del rango ASCII de 7 bits, además de exigir longitud válida y terminador NUL.
- Se añadieron regresiones para una descripción ASCII v2 válida y otra con un byte no ASCII; la descripción malformada devuelve cadena vacía en vez de exponer texto Latin-1 no conforme.
- No se altera la lectura `mluc` de perfiles v4 ni la validación de OutputIntent PDF/X.
- CI pendiente sobre el HEAD que contiene la corrección y su prueba.


## 18/12/2026 — UTF-16 estricto al exponer descripciones ICC mluc

- `IccProfile.description()` comprueba ahora los pares surrogate UTF-16 del registro `mluc` seleccionado antes de decodificarlo.
- Las secuencias altas/bajas aisladas o mal emparejadas devuelven descripción vacía; los pares válidos se conservan sin alteración.
- Se añadieron regresiones para descripción malformada en un perfil ICC genérico (fuera de la validación específica PDF/X) y para un carácter suplementario válido.
- La corrección evita que el decodificador UTF-16 sustituya silenciosamente datos ICC inválidos por U+FFFD. CI pendiente sobre el HEAD actualizado.


## 18/12/2026 — Validación integral de tablas ICC mluc

- `IccProfile.description()` valida ahora los bytes reservados del encabezado `mluc`, los códigos de idioma/país, los límites y la alineación de cada cadena, y las secuencias UTF-16 de todos los registros antes de devolver una descripción.
- Una traducción `en-US` correcta ya no puede ocultar registros multilingües adyacentes malformados; se conserva la prioridad `en-US`, después otro idioma inglés y finalmente el primer registro.
- Se añadieron regresiones para bytes reservados no nulos y un surrogate malformado en un registro no seleccionado.
- La distribución ESM/CommonJS se sincronizó mediante la compilación del repositorio; la validación CI de este HEAD está pendiente.


## Geometría derivada de imágenes: rechazo de desbordamientos — 18/12/2026

- `PdfDocument.image()` valida ahora la proporción visible, las dimensiones inferidas y la caja envolvente después de aplicar rotación. También comprueba que las dimensiones y coordenadas de la matriz de recorte sean finitas antes de serializar operadores PDF.
- Se añadieron regresiones con entradas individualmente finitas (`Number.MAX_VALUE`) que antes podían desbordar al calcular la caja rotada o al reconstruir el tamaño completo de una imagen recortada. Los casos deben rechazarse sin mover el cursor del documento.
- Código: `c2aee527ada81b146d151fb2a0ca9f0db746e2e0`; pruebas: `2f1cee5d6b1278b5c6e3177d1b0aa94754cfc24c`.
- La matriz CI para el nuevo HEAD queda pendiente; no se declara PASS hasta que termine.

- Segunda revisión de la misma ruta: también se validan las dimensiones tras el ajuste automático a la página y los extremos/centros de la matriz de colocación. Se cubren el subdesbordamiento a cero al escalar y el desbordamiento de `x + width/2` con posición explícita. Código adicional: `ee2b62b5b689d1cbb0d30268b65df2009a33cdf9`; pruebas adicionales: `fb40ad9f1cc926779566e934e91539052ee0f4ca` y `24dc4fea44b61e8d5193c0108cb26c8e1ea94c7f`.


## 18/12/2026 — Validación de esquinas transformadas en imágenes rotadas

- **Implementado:** la colocación comprueba la finitud de las cuatro esquinas después de aplicar la matriz de rotación. Se difiere el registro del recurso de imagen y de la colocación hasta que la geometría completa sea válida.
- **Regresión:** coordenadas y dimensiones finitas que generan desbordamiento únicamente después de rotar 45°; la prueba exige rechazo sin modificar operadores, recursos ni cursor.
- **Archivos:** `src/document.ts`, distribuciones ESM/CommonJS, `test/smoke.test.js`, README, CHANGELOG y ESTADO.
- **Validación:** pendiente de GitHub Actions sobre el commit que contiene este cambio. La ejecución #50290756554 del HEAD anterior terminó `action_required`, sin jobs ejecutados; no se considera PASS.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.


## CI de revisión intermedia de geometría de imágenes — 18/12/2026

- La ejecución #50313621158 sobre el commit intermedio `0cb71b0a` ejecutó la matriz Node 18/20/22/24 y terminó con dos fallos de pruebas: una aserción previa de PPI visible y la regresión nueva de recursos, esta última porque el commit intermedio aún registraba el XObject antes de comprobar la geometría.
- El registro anticipado se eliminó en los commits posteriores; la rama actual debe volver a ejecutar la suite para verificar esa corrección. El fallo de PPI se conserva como fallo observado y no se marca como resuelto sin una ejecución que lo confirme.
- No se consideran ejecutados los preflights PDF/A/PDF/X de esa ejecución: sus jobs dependientes quedaron omitidos tras fallar la matriz.


## Caché de imágenes: identidad de contenido SHA-256 — 18/12/2026

- **Implementado:** la caché de imágenes usa SHA-256 sobre los bytes de entrada en lugar de SHA-1. La deduplicación sigue siendo por contenido exacto, sin cambiar la salida para entradas ordinarias.
- **Regresión:** bytes idénticos reutilizan un XObject y contabilizan dos colocaciones; un raster con bytes distintos genera un segundo XObject.
- **Archivos:** `src/document.ts`, `dist/document.js`, `dist/cjs/document.js`, `test/smoke.test.js`, `CHANGELOG.md`, `ESTADO.md`.
- **Validación:** pendiente de la nueva ejecución CI sobre el HEAD actualizado. No se atribuyen resultados de commits anteriores a este cambio.


## CI completa de caché SHA-256 y geometría de imágenes — 18/12/2026

- La ejecución GitHub Actions [#50314481514](https://github.com/CMarcos12/desarrollo2/actions/runs/50314481514), sobre el HEAD `858a430d0f8187f4a4cbf31d62f302cf23604608`, terminó con conclusión **success**.
- Matriz de pruebas y compilación: Node.js 18, 20, 22 y 24 — PASS.
- Preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4 — PASS.
- Validación PDF/A-1b, PDF/A-2b y PDF/A-3b mediante veraPDF — PASS.
- Queda confirmado en CI el test de regresión SHA-256 de la caché de imágenes, junto con las pruebas de geometría y registro diferido de recursos incluidas en ese HEAD.
- **Nota histórica (16–17/12/2026):** las referencias a callas en este registro describen ejecuciones antiguas y una integración que fue retirada. No representan un requisito vigente, una dependencia ni un bloqueo. El proyecto continúa sin callas; la verificación actual está descrita en el estado vigente.
- El PR #5 permanece abierto, en borrador y sin fusionar; `main` no se modifica.
