## BMP: máscaras de transparencia

La decodificación BI_BITFIELDS solo trata el canal alpha como tal cuando existe el campo de máscara alpha explícito en una cabecera DIB que lo define. Un DWORD adicional tras una cabecera BITMAPINFOHEADER de 40 bytes no se interpreta como transparencia.

## JPEG: precisión de muestra

El lector de JPEG solo acepta precisión de 8 bits por componente, coherente con el decodificador raster y con el valor /BitsPerComponent 8 declarado en los XObjects de imagen PDF. Los JPEG de otra precisión se rechazan explícitamente en lugar de incrustarse con metadatos contradictorios.

## Memoria: caché LRU de transformaciones ICC — 16/12/2026

- `PdfDocument` limita a ocho las transformaciones ICC/CLUT retenidas por documento y refresca las entradas al reutilizarlas; al alcanzar el límite expulsa la menos reciente para acotar memoria en documentos con muchos perfiles de imagen distintos.
- Regresión: diez perfiles de origen sintéticos, límite estable, refresco LRU y expulsión de la entrada correcta.
- Código `src/document.ts` / `test/smoke.test.js`; distribución ESM/CJS regenerada por CI.
- GitHub Actions [#49880779781](https://github.com/CMarcos12/desarrollo2/actions/runs/49880779781), run 1678, sobre el código `19e043a1e72ec091b79a9a0fb3498499404ca21b`: Node.js 18/20/22/24 PASS, 198/198 pruebas en las suites; preflight estructural PDF/X-1a/X-3/X-4 PASS; Kura 1.4.1 aceptó los tres positivos con cero hallazgos y rechazó los tres negativos con un hallazgo cada uno; veraPDF PDF/A-1b/2b/3b PASS.
- callas pdfToolbox SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. No se declara certificación ISO 15930 independiente.

---

## JPEG/YCCK: inspección de muestras PDF comprimidas — 16/12/2026

- Las regresiones de conversión ahora localizan el XObject /Subtype /Image, resuelven la longitud de su stream y descomprimen /FlateDecode antes de comparar muestras CMYK/RGB con la transformación ICC de referencia.
- GitHub Actions [#49878968103](https://github.com/CMarcos12/desarrollo2/actions/runs/49878968103), sobre el código `411d1730c459078490430cab76d75dcb800aa110`: matriz Node.js 18/20/22/24 PASS; Node.js 18 ejecutó 197/197 pruebas. Preflight PDF/X estructural y Kura 1.4.1 PASS (tres fixtures válidos con cero hallazgos y tres negativos rechazados); veraPDF PDF/A-1b/2b/3b PASS. callas pdfToolbox SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted.

---

## ICC mBA / PCS Lab: regresión ampliada — 16/12/2026

- La prueba de matriz mBA con PCS Lab ahora verifica un efecto observable: la CLUT usa el eje L* y el resultado cambia al duplicar ese eje mediante una matriz no identidad.
- Código de prueba: `test/smoke.test.js`; commit `0bb3264e3a43e102682341895d976ed69ebf0633`.
- Esta revisión aún no tiene una ejecución CI asociada. Los resultados CI anteriores no se extrapolan a este SHA.

## Desarrollo ICC más reciente — 16/12/2026

- CI [#49844867234](https://github.com/CMarcos12/desarrollo2/actions/runs/49844867234), HEAD `2f8f001756bd03dd25f1787bf99c61eff8562433`: matriz Node.js 18/20/22/24 PASS; preflight PDF/X estructural PASS; veraPDF PDF/A-1b/2b/3b PASS.
- Las regresiones del parser ICC y JPEG APP2 están incluidas en esa ejecución aprobada. Se verificaron el aislamiento de bytes de perfiles, el solapamiento de tags, el identificador ICC APP2 completo y fragmentos truncados.
- Las pruebas mAB/mBA cubren transformaciones CMYK B2A, matriz, CLUT, curvas A/B/M compartidas exactamente, rangos solapados, offsets, bytes reservados, precisión CLUT, dimensiones de rejilla y correspondencia de dirección. Las pruebas añadidas después de ese HEAD —precisión/rejilla CLUT, transformación RGB `mAB` A2B y matriz `mBA` no identidad con PCS Lab— están pendientes de su propia CI. La ejecución intermedia #49848510267 falló al cargar una expresión regular inválida de una prueba experimental ya retirada; no se atribuye ese fallo al parser ICC.
- callas pdfToolbox SKIPPED por falta de CLI licenciado, perfiles KFPX y runner self-hosted. No se declara certificación independiente ISO 15930.
- El resultado CI corresponde exactamente al SHA indicado; los cambios documentales posteriores no alteran el código validado.

## Última verificación de conformidad — 16/12/2026

- CI [#49834148326](https://github.com/CMarcos12/desarrollo2/actions/runs/49834148326), run 1567, SHA de workflow `c0233a24fd03d3119894a946796748a7e85a0a32`: 176/176 pruebas aprobadas en Node.js 18, 20, 22 y 24.
- veraPDF: PDF/A-1b/2b/3b PASS.
- qpdf, preflight estructural y Kura 1.4.1: PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4 PASS; Kura aceptó los fixtures válidos sin hallazgos y rechazó los negativos.
- El motor ICC CLUT precalcula strides y reutiliza buffers en la interpolación 4D; se añadieron regresiones de interpolación multicanal.
- callas pdfToolbox continúa SKIPPED por falta de CLI/licencia, perfiles KFPX y runner dedicado; no se declara certificación independiente ISO 15930.

## JPEG: validación estricta de Adobe APP14 — 16/12/2026

- `jpegInfo()` ahora rechaza segmentos Adobe APP14 con longitud distinta de 14 bytes y marcadores Adobe APP14 duplicados. Evita interpretar el espacio de color con metadatos incompletos o contradictorios.
- Se añadieron regresiones para APP14 truncado y duplicado, manteniendo la cobertura de compatibilidad por número de componentes y orden de marcadores.
- Código: `src/jpeg.ts`; pruebas: `test/smoke.test.js`.
- Validación CI de esta tanda: pendiente. La última ejecución previa, #49809202783, aprobó Node.js 18/20/22/24, veraPDF PDF/A y preflight estructural/Kura PDF/X; callas quedó omitido por falta de CLI/licencia y runner.
- Esta corrección no sustituye pruebas con corpus JPEG de producción ni certifica por sí sola todos los perfiles PDF.

---

## ICC: validación de bits reservados de cabecera — 16/12/2026

- El parser ICC v2/v4 valida el campo de indicadores de cabecera (offset 44): solo admite los bits definidos de perfil incrustado e independiente; rechaza los bits reservados 2–31 antes de procesar la tabla de etiquetas.
- Pruebas positivas para las cuatro combinaciones válidas (0–3) y negativas para bits reservados bajos, altos y todos activados.
- Sincronizados `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`; pruebas en `test/icc-pdfx-class.test.js`.
- CI [#49809202783](https://github.com/CMarcos12/desarrollo2/actions/runs/49809202783): 165/165 pruebas PASS en Node.js 18, 20 y 22 (0 fallos); Node.js 24 PASS. veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X-1a/X-3/X-4 y Kura PASS. callas SKIPPED por falta de CLI/licencia y runner habilitado.
- La comprobación valida el campo de flags de cabecera; no certifica por sí sola la conformidad completa de un perfil ICC ni la calidad colorimétrica.

---

## JPEG: rechazo temprano de cabeceras con componentes/muestreo no admitidos — 16/12/2026

- `jpegInfo()` ahora rechaza recuentos de componentes distintos de 1, 3 o 4 antes de que `decodeJpeg()` reserve los planos de coeficientes.
- Se valida además el límite JPEG de 10 bloques de datos por MCU; las cabeceras con factores de muestreo abusivos se rechazan antes de las asignaciones grandes.
- Regresiones para 2, 5, 16 y 255 componentes, y para una MCU con 64 bloques solicitados.
- CI [#49805365445](https://github.com/CMarcos12/desarrollo2/actions/runs/49805365445): Node.js 18/20/22/24 PASS (162 pruebas, 0 fallos por versión); qpdf, preflight estructural PDF/X-1a/X-3/X-4, Kura 1.4.1 y veraPDF PDF/A-1b/2b/3b PASS. callas SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. No se afirma certificación ISO 15930.
- Distribución ESM/CommonJS actualizada en `fc2a6a80c288f2feeadc0054cc6a32eda2eb1d19`.

---

> **CMYK fallback reporting — 2026-12-16:** el atajo RGB neutro→K ahora también marca la conversión como aproximada cuando no se aplica una transformación ICC. La regresión cubre el caso con perfil de destino presente y gestión desactivada. CI #49802456995 PASS: Node.js 18/20/22/24 (161 pruebas por versión), qpdf y preflight estructural PDF/X, Kura 1.4.1 y veraPDF PDF/A-1b/2b/3b. callas sigue omitido por falta de licencia/CLI/perfiles KFPX/runner; no se declara certificación ISO 15930.

> **CI #49799689765 — 2026-12-16:** el límite de memoria de curvas ICC quedó validado. Build y 161 pruebas aprobadas en Node.js 18, 20, 22 y 24. veraPDF aprobó PDF/A-1b/2b/3b. Preflight PDF/X estructural y Kura 1.4.1 aprobados para PDF/X-1a, X-3 y X-4: fixtures válidos con cero hallazgos y negativos rechazados. callas continúa omitido por falta de entorno/licencia; no se afirma certificación normativa independiente.

> **Seguridad ICC:** las curvas muestreadas se limitan a 1.000.000 de muestras antes de asignar memoria de trabajo; esto evita perfiles con curvas desproporcionadas que disparen grandes asignaciones al parsear. La regresión de límite se añadió a la suite y queda pendiente el CI de esta revisión.

> **Verificación CI #49798351660 (run 1469, 2026-12-16):** matriz Node.js 18/20/22/24 aprobada; build y suite completa aprobados en las cuatro versiones. qpdf y preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4 aprobados; Kura 1.4.1 aceptó los tres fixtures válidos con cero hallazgos y rechazó los tres negativos. veraPDF aprobó PDF/A-1b, PDF/A-2b y PDF/A-3b. callas pdfToolbox quedó omitido por falta de CLI/licencia, perfiles KFPX y runner self-hosted; por tanto, no se declara certificación independiente ISO 15930.

> **Gestión ICC:** `ColorTransform` toma una instantánea inmutable de la intención de renderizado y de la compensación de punto negro para evitar que cambios posteriores en las opciones del llamador alteren una transformación ya preparada. Pendiente de validación CI.

> **Distribución:** la validación Unicode y el escape de cadenas se han sincronizado en las salidas ESM (`dist/pdf.js`) y CommonJS (`dist/cjs/pdf.js`). La regeneración y las pruebas automáticas deben confirmarse en CI.

> **Serialización de texto PDF:** se corrigió el reconocimiento de ASCII imprimible y el escape de paréntesis y barras inversas; los controles se codifican como UTF-16BE. Se añadieron regresiones para ASCII y Unicode. La validación CI de esta revisión está pendiente.

> **Unicode PDF:** `pdfText()` valida pares sustitutos UTF-16 antes de serializar cadenas Unicode PDF; se agregaron pruebas para caracteres BMP, emoji y secuencias inválidas. La CI de esta ampliación está pendiente.

> **Integridad ICC/CLUT:** las muestras de interpolación permanecen privadas, `data` devuelve una copia defensiva y la rejilla queda congelada. Esta ampliación está implementada y su validación CI está pendiente.

> **Estado de verificación del HEAD:** se añadió validación estricta del token de versión PDF en el escritor de bajo nivel, con regresiones para versiones admitidas y entradas malformadas. Esta tanda todavía requiere una ejecución CI completa; los resultados históricos que aparecen abajo corresponden a sus respectivos commits y no se presentan como validación de este cambio.

# Verificación CI más reciente — 2026-12-16

La ejecución [GitHub Actions #49795073698](https://github.com/CMarcos12/desarrollo2/actions/runs/49795073698), sobre el código fuente `bee9f66938000b91581af28d206dd354a82c7de9`, verificó:

- Node.js 18, 20, 22 y 24: compilación TypeScript y suite de 158 pruebas aprobadas en cada entorno (632 ejecuciones, cero fallos).
- PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: preflight estructural, qpdf y contraste Kura 1.4.1 aprobados.
- PDF/A-1b, PDF/A-2b y PDF/A-3b: veraPDF aprobó los tres perfiles.
- TtfFont mantiene privados los bytes y el directorio de tablas; data, table() y tables exponen copias defensivas.
- Los perfiles ICC de runtime se copian antes de crear las transformaciones.
- spotColor() y deviceNColor() devuelven estructuras profundamente inmutables; toRgb() no devuelve alias del array RGB original y DeviceN rechaza arrays dispersos de nombres.
- Los atributos XML se almacenan en diccionarios sin prototipo, evitando colisiones con nombres como __proto__, constructor y toString.
- Los perfiles RGB no se clasifican como sRGB por su descripción textual: solo se omite la transformación si los bytes ICC coinciden con el perfil sRGB canónico. Se agregó una regresión con un perfil no sRGB etiquetado engañosamente como sRGB.
- La distribución ESM/CommonJS fue regenerada en el commit `e8f72347b22413a7a106d4c556c400e2f2b91375`.

callas pdfToolbox se omitió porque faltan el CLI licenciado, los perfiles KFPX y el runner self-hosted. El preflight estructural y Kura son verificaciones útiles, pero no sustituyen la validación normativa independiente ni permiten declarar certificación ISO 15930.

---
# Archivos asociados en PDF/A-3b

PDF/A-3b permite adjuntar archivos como contenido asociado. MIConversorPDF acepta attachments únicamente con profile: "pdfa-3b" y exige nombre seguro, Buffer, MIME type y relación semántica:

```ts
const doc = new PdfDocument({
  profile: "pdfa-3b",
  attachments: [{
    filename: "source-data.json",
    data: Buffer.from(JSON.stringify({ id: 123 }), "utf8"),
    mimeType: "application/json",
    relationship: "Data",
    description: "Datos estructurados de origen",
  }],
});
```

Cada archivo se incrusta con Subtype, Params (tamaño, MD5 y fecha de modificación), F/UF y AFRelationship; además, se referencia desde AF en el catálogo y el árbol de nombres Names/EmbeddedFiles. PDF/A-1b no permite archivos incrustados. PDF/A-2b permite únicamente adjuntar documentos PDF/A conformes de las partes 1 o 2; esta API todavía los rechaza porque aún no valida externamente la conformidad de cada PDF adjunto. PDF/A-3b permite otros formatos y se verifica con veraPDF en CI. La validación limita cada nombre a 255 bytes UTF-8 y cada descripción a 4096 bytes UTF-8, además de rechazar caracteres de control; esto evita metadatos de archivo desproporcionados y nombres multibyte que excedan el límite codificado.

---
# Gestión ICC estricta para CMYK

Para exigir una conversión colorimétrica real y evitar cualquier degradación silenciosa a RGB→CMYK aproximado, activa `requireIccColorManagement` y proporciona un perfil ICC CMYK de destino:

```ts
const doc = new PdfDocument({
  profile: "cmyk",
  iccCmyk: readFileSync("FOGRA39L_coated.icc"),
  requireIccColorManagement: true,
});
```

En este modo, el conversor exige un perfil ICC de clase Output (prtr), con PCS Lab o XYZ y las tablas de transformación de salida verificadas; rechaza la generación CMYK sin perfil de destino, no permite desactivar la gestión ICC, no sustituye fallos de transformación por la conversión matemática aproximada y rechaza imágenes CMYK sin perfil ICC de origen. Los vectores, textos, imágenes y alternativos de tintas Separation/DeviceN se etiquetan con un espacio ICCBased CMYK que referencia el perfil de destino. Las imágenes en escala de grises usan su perfil ICC GRAY para convertirse a CMYK; en modo estricto se rechazan si no tienen perfil de origen. Fuera del modo estricto, la escala de grises sin perfil se asigna a tinta K y se informa como conversión no colorimétrica. Los colores CMYK especificados explícitamente como componentes CMYK se conservan como valores del espacio de destino. El modo de compatibilidad existente permanece disponible si no se activa esta opción y advierte cuando utiliza conversión aproximada.

La opción refuerza el control de conversión; no constituye por sí sola una certificación colorimétrica ni una validación de imprenta. La conformidad final depende también de los perfiles, los objetos PDF emitidos y el preflight externo.

---

## PDF/X: validación de recursos anidados

Además de validar los diccionarios de recursos de página, el preflight comprueba que los diccionarios /Resources anidados en formularios y patrones sean objetos PDF válidos. También valida /ExtGState y sus entradas durante la inspección de espacios de color y transparencia. Los casos negativos comprueban que recursos escalares o referencias malformadas no interrumpan silenciosamente la inspección. Esta comprobación es estructural y no sustituye la certificación normativa independiente.

## PDF/X: validación de recursos gráficos

Los recursos PDF /ColorSpace, /XObject y /Pattern deben tener diccionarios válidos y sus entradas gráficas deben resolver a objetos PDF válidos. El preflight aplica estas comprobaciones a los recursos de página y a los recorridos de formularios, patrones e imágenes, y rechaza arrays, escalares y referencias que antes podían quedar sin inspección. Las pruebas incluyen casos negativos. Es una validación estructural, no una certificación ISO 15930.

## PDF/X: validación estricta de ExtGState y sobreimpresión

Los recursos /ExtGState deben ser diccionarios PDF válidos, y cada entrada nombrada debe resolver a un diccionario de estado gráfico. El preflight rechaza recursos raíz o entradas malformadas en lugar de omitirlos silenciosamente, y valida los tipos de /OP, /op y /OPM. Incluye casos negativos para los recursos inválidos. La verificación es estructural y no sustituye un validador normativo independiente.

## PDF/X: apariencias de anotación y transparencias

El preflight inspecciona los streams de apariencia de anotaciones (/AP /N, /R y /D) además de los recursos normales de página. Comprueba grupos de transparencia, máscaras suaves y estados alpha ocultos en esos streams: PDF/X-1a y PDF/X-3 los rechazan, mientras PDF/X-4 permite las transparencias admitidas por su perfil. Las pruebas sintéticas cubren apariencias válidas e inválidas. Esta ampliación es estructural y no constituye certificación ISO 15930.

# MiConversorPDF 2.1

## PDF/X: identificación correcta por edición ISO 15930 — 2026-12-16

- **PDF/X-1a:2003 y PDF/X-3:2003:** la identificación normativa principal está en `/Info /GTS_PDFXVersion`. Cuando se refleja en XMP se utiliza el esquema Adobe `pdfx` (`http://ns.adobe.com/pdfx/1.3/`), no `pdfxid`.
- **PDF/X-4:** la identificación obligatoria está en XMP mediante `pdfxid:GTS_PDFXVersion` (`http://www.npes.org/pdfx/ns/id/`). El diccionario `/Info` es opcional; si existe, los valores PDF/X que incluya deben ser coherentes con XMP.
- **`GTS_PDFXConformance` no se añade a ninguno de los perfiles soportados.** No debe confundirse PDF/X-1a:2003 con el mecanismo histórico de PDF/X-1a:2001.
- El preflight aplica pruebas positivas y negativas independientes a los namespaces `pdfx` y `pdfxid`, rechaza propiedades `GTS_PDFXConformance` en los tres perfiles soportados y comprueba que PDF/X-4 siga siendo válido sin `/Info`.

Referencias técnicas: [Library of Congress — PDF/X identification](https://www.loc.gov/preservation/digital/formats/fdd/fdd000124.shtml), [ISO 15930-7:2010 preview](https://previewnorm.com/iso/ISO%2015930-7-2010%20PDF.pdf), [hyperxmp — PDF/X metadata extensions](https://ctan.math.utah.edu/tex-archive/macros/latex/contrib/hyperxmp/hyperxmp.pdf).

## PDF/X: atributos DeviceN y colorantes de proceso

Para cada entrada de `/Colorants`, también se exige que el nombre de la clave coincida con el nombre de colorante del espacio `/Separation` asociado.

También se inspeccionan los atributos opcionales `/MixingHints`: orden de impresión, solidez por colorante y funciones de ganancia de punto. Se rechazan nombres no declarados, duplicados y valores de solidez fuera del intervalo permitido.

El preflight valida la coherencia de los atributos opcionales `/Colorants` y `/Process` de espacios DeviceN. Comprueba que los nombres de colorantes estén declarados en el espacio DeviceN, que cada entrada de `/Colorants` sea un espacio Separation y que `/Process /Components` sea una lista única, declarada y dimensionalmente compatible con `/Process /ColorSpace`.

Se incluyen regresiones para diccionarios /Colorants mal formados, nombres de colorantes no declarados, componentes de proceso inexistentes y espacios de proceso con aridad incorrecta.

## PDF/X: espacios de mezcla en grupos de transparencia

Los nombres de recursos usados en `/CS` también se resuelven contra `/ColorSpace`. Se rechazan aliases DeviceRGB no compatibles y nombres de espacio de mezcla sin definición.

El preflight inspecciona también el `/CS` declarado por grupos de transparencia en Form XObjects, patrones y grupos de soft mask. Esto evita que un espacio de mezcla DeviceRGB escape a las reglas de color aplicadas a los recursos de página.

## PDF/X: metadatos y rangos de ICCBased

Los nombres alternativos no estándar también se resuelven contra el diccionario de recursos `/ColorSpace`; se rechazan aliases inexistentes sin descartar nombres válidos definidos por el documento.


Cuando un stream ICCBased declara `/Metadata`, el preflight exige una referencia indirecta a un stream XML de metadatos. También se prueban rangos incompletos e invertidos, fechas ICC inválidas e iluminantes PCS distintos de D50.

## PDF/X: clases y semántica de perfiles ICCBased

El preflight admite las clases ICC permitidas por PDF 32000-1 para espacios ICCBased (input, display, output y color-space), incluye los perfiles Lab de tres componentes y comprueba la fecha de cabecera, el iluminante PCS D50 y la correspondencia de componentes del `/Alternate`. Referencia: PDF 32000-1:2008, 8.6.5.5 y tabla 68.


## PDF/X: integridad de perfiles ICCBased

En PDF/X-3 y PDF/X-4, el preflight inspecciona los streams ICCBased incrustados, comprueba la correspondencia entre la firma de espacio y `/N`, la versión ICC, el PCS, los rangos y la integridad de la tabla de tags. PDF/X-1a continúa rechazando ICCBased. Estas verificaciones estructurales no sustituyen la validación normativa independiente.


## PDF/X: validación estricta de fechas Info

El preflight de PDF/X valida que `/CreationDate` y `/ModDate` del diccionario Info utilicen la sintaxis de fecha PDF (`D:YYYY...`) y que sus componentes gregorianos, horas y desplazamientos horarios estén dentro de rango. Se incluyen casos válidos e inválidos para los tres perfiles. La comprobación complementa el control de metadatos, pero no sustituye un preflight normativo independiente.


## PDF/X: tintas DeviceN y funciones calculadoras — 2026-12-15

- Cada espacio `/DeviceN` generado incluye un diccionario `/Colorants` con una entrada `/Separation` indirecta por cada tinta, su alternativo CMYK y su función de transformación individual. El atributo evita fixups del motor Kura y mantiene compatibilidad con PDF 1.4/1.6: no se declara `/Subtype`, introducido en PDF 1.6.
- El preflight resuelve las referencias indirectas del diccionario `/Colorants` y valida cada espacio `/Separation`.
- Los streams FunctionType 4 se analizan como un único procedimiento calculador entre llaves; el análisis estático ejecuta su cuerpo sobre la pila abstracta y comprueba la aridad exigida por `/Range`.
- `generate-pdfx-fixtures.mjs` produce también un fixture negativo sintácticamente válido por perfil: cambia la clave obligatoria `/OutputIntents` por una clave desconocida conservando la longitud binaria. qpdf confirma que los seis archivos son sintácticamente legibles; Kura debe aceptar los tres positivos con cero hallazgos y rechazar los tres negativos con al menos un hallazgo.
- `preflight:pdfx:kura` conserva los seis informes JSON y sus diagnósticos. El preflight estructural propio inspecciona solo los tres fixtures positivos y mantiene sus propios controles negativos internos.
- CI #49619052234: matriz Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 acepta los tres positivos (0 hallazgos) y rechaza los tres negativos (1 hallazgo cada uno); veraPDF PDF/A-1b/2b/3b PASS. callas sigue pendiente de licencia/configuración. Estos resultados no constituyen certificación normativa independiente PDF/X.


## PDF/X: contraste adicional con Kura — 2026-12-15

La CI ejecuta también **Kura 1.4.1** (paquete `kura-pdf`, instalado solo en el runner) en modo `--check` contra los fixtures PDF/X-1a, PDF/X-3 y PDF/X-4 generados con FOGRA39. Se exige `compliant: true` y cero hallazgos. Esta es una segunda implementación externa útil para detectar divergencias; **no se presenta como certificación independiente**, porque Kura documenta que su modo de comprobación no sustituye un validador independiente. La validación normativa independiente sigue pendiente de callas pdfToolbox con licencia y perfiles KFPX configurados. Kura se instala en el entorno efímero de CI y no se incorpora como dependencia de ejecución ni se distribuye con el paquete. Referencias: [Kura CLI](https://github.com/alam00000/bentopdf-kura/blob/main/docs/cli.md), [metodología de conformidad](https://github.com/alam00000/bentopdf-kura/blob/main/docs/conformance.md) y [modo de comprobación](https://github.com/alam00000/bentopdf-kura/blob/main/docs/check-mode.md).


### PDF/X font descriptor note

The generator emits `/CIDSet` for PDF/A-1 subsets where ISO 19005-1 requires it. It omits that optional entry for PDF/X output: ISO 15930 requires the fonts used for printing to be embedded, but does not make `/CIDSet` a PDF/X conformance requirement. Avoiding an optional subset map that a second engine cannot independently reconcile prevents a misleading font-coverage declaration; the embedded font program, CID mapping, widths and Unicode map remain preflighted. The PDF/X CI fixture asserts this behavior and Kura check mode cross-checks all three profiles. This does not replace validation by a licensed independent PDF/X validator.


## PDF/X: registro de CMaps predefinidos — 2026-12-15

- `/Encoding` y `/UseCMap`, cuando contienen nombres, se contrastan con los nombres de CMaps predefinidos de la tabla 118 de PDF 32000-1:2008; ya no se acepta cualquier nombre arbitrario.
- La lista incluye las colecciones CJK y `Identity-H`/`Identity-V`; se agregan regresiones para nombres japoneses/Unicode válidos y nombres desconocidos.
- Los streams CMap incrustados validan la envoltura `begincmap/endcmap`, exigen rangos de codespace locales o heredados mediante `usecmap`/`/UseCMap`, y comprueban contadores y operandos hexadecimales de codespace/CID, rangos y destinos CID. Los códigos deben medir entre uno y cuatro bytes; los rangos codespace no pueden solaparse y los mappings CID deben quedar dentro de un codespace compatible y no solaparse; la evaluación semántica completa de cada mapping y su correspondencia efectiva con los glifos CIDFont sigue pendiente.
- Los tint transforms FunctionType 4 comprueban estáticamente el subdesbordamiento de pila, la profundidad final frente a `/Range` cuando es demostrable y el equilibrio de profundidad entre ramas `if`/`ifelse`; las ramas literales no seleccionadas no se ejecutan en el análisis. Los operadores `copy` con profundidad dinámica limitan la prueba de aridad. Esto no ejecuta el lenguaje PostScript ni sustituye la validación externa.
- Las imágenes y sus máscaras requieren ahora Width/Height/BitsPerComponent y muestras color-key con tipos numéricos PDF estrictos; también se evita coercionar alfa y SMaskInData al validar transparencia.
- El ICC del OutputIntent valida fecha/hora gregoriana y los tipos de datos de los tags obligatorios de descripción, copyright y punto blanco.
- Los flags `/F` de anotación se validan como enteros PDF sin signo de 32 bits antes de clasificar apariencias no imprimibles y aplicar excepciones de inspección.
- Los XObjects de imagen validan los tipos booleanos de `/ImageMask` y `/Interpolate`, la aridad/tipos de `/Decode` y los nombres admitidos de `/Intent`. También contemplan las excepciones PDF de JPXDecode e ImageMask, incluido el uso de máscaras alfa empaquetadas. Las soft masks siguen las restricciones de `/DeviceGray`, `/Matte` y dimensiones condicionales del PDF 1.7.


## PDF/X: diccionario de CMap incrustado — 2026-12-15

- Para `/Encoding` basado en un stream CMap, el preflight exige `/Type /CMap`, `/CMapName` de tipo nombre y `/CIDSystemInfo` con `Registry`, `Ordering` y `Supplement` válidos.
- Al tratarse de una fuente Type0 con un único CIDFont descendiente, se exige que `Registry` y `Ordering` coincidan entre el CMap incrustado y el CIDFont. Los CMaps predefinidos por nombre, incluidos `Identity-H` y `Identity-V`, no se someten a esta comparación de diccionarios incrustados.
- Las pruebas incluyen CMap válido, nombre predefinido, tipo incorrecto, nombre ausente, información de colección incompatible, suplemento ausente, contadores/rangos incoherentes y CID fuera de rango. El análisis es estructural, no ejecuta el programa CMap ni demuestra la correspondencia de cada CID con los glifos de la fuente.


## PDF/X: campos obligatorios de CIDFont — 2026-12-15

- El preflight exige `/Type /Font`, `/Subtype` CIDFontType0 o CIDFontType2 y `/BaseFont` de tipo nombre en cada descendiente Type0.
- Se valida `/CIDSystemInfo` con `/Registry`, `/Ordering` y `/Supplement` de tipos y valores básicos correctos; el `/FontDescriptor` debe estar presente como diccionario indirecto.
- Se añaden controles positivos y negativos para los campos obligatorios. No se afirma todavía compatibilidad semántica entre el CMap y la colección CIDSystemInfo.


## PDF/X: Encoding CMap indirecto en fuentes Type0 — 2026-12-15

- El preflight resuelve `/Encoding` antes de clasificarlo: acepta un nombre CMap directo, un nombre CMap contenido en un objeto indirecto o un stream CMap incrustado.
- Se añade una regresión positiva para la referencia indirecta a `/Identity-H`; las referencias a objetos indirectos que no sean nombres CMap ni streams siguen rechazándose.
- La comprobación valida la forma y resolución del objeto, no interpreta los códigos, rangos ni mappings internos del CMap.


Convierte **documentos Word (.docx)** —con imágenes, cuadros de texto, formas, gráficos y tablas—, texto, CSV, imágenes y descripciones JSON a **PDF, PDF/A (1b, 2b, 3b), PDF CMYK y PDF/X (1a, 3, 4)**,
con **gestión de color por perfil ICC** y soporte para **30 idiomas** (incluidos los de derecha a izquierda y las escrituras índicas).

Está escrito en **TypeScript puro y sin dependencias en tiempo de ejecución** (solo módulos incluidos en Node.js: `fs`, `zlib`, `crypto`, `path`).
Todo el código se escribió desde cero: lector de ZIP/XML/DOCX, escritor PDF, lector y recortador de fuentes TrueType/OpenType (glyf y CFF/.otf/.ttc), con comprobaciones de límites de tablas, métricas y offsets de glifos,
motor tipográfico OpenType (GSUB/GPOS/GDEF), algoritmo bidireccional, motores de *shaping* árabe e índico, diseño de párrafos, decodificadores PNG y JPEG,
y el motor de color ICC.

## Instalación

```bash
npm install      # solo herramientas de desarrollo (TypeScript y tipos de Node)
npm run build    # compila a dist/
```
Requiere Node.js 18 o superior con ICU completo (el de nodejs.org lo incluye).

## Uso rápido

```bash
# Word → PDF/A
node dist/cli.js informe.docx -f pdfa-2b --font NotoSans-Regular.ttf --font-bold NotoSans-Bold.ttf -o salida

# Varios idiomas: fuentes de respaldo (ver FUENTES.md)
node dist/cli.js informe.docx -f pdf --font NotoSans-Regular.ttf --fallback "NotoSansArabic-Regular.ttf,NotoSansCJK-Regular.ttc#2@zh"

# Imprenta con gestión de color ICC (FOGRA39), sangrado de 3 mm
node dist/cli.js folleto.docx -f pdfx-4 --icc-cmyk FOGRA39L_coated.icc --condicion FOGRA39 --sangrado 3 --font Fuente.ttf

# Unir varios archivos en un PDF
node dist/cli.js a.docx datos.csv foto.jpg --unir -o todo.pdf --font Fuente.ttf
```
Entradas: `.docx` `.txt` `.csv` `.json` (ver `ejemplos/informe.json`) `.jpg` `.png`, o carpetas.
Opciones de color: `--intencion perceptual|relative|saturation`, `--sin-bpc`, `--sin-gestion`.

| Perfil | Qué produce |
|---|---|
| `pdf` | PDF 1.7 normal (RGB) |
| `cmyk` | PDF 1.6 con colores e imágenes en CMYK |
| `pdfa-1b` / `pdfa-2b` / `pdfa-3b` | PDF/A con fuentes incrustadas, XMP y Output Intent sRGB |
| `pdfx-1a` / `pdfx-3` / `pdfx-4` | PDF/X en CMYK con Output Intent, TrimBox/BleedBox y marcas GTS_PDFX |

## API para JavaScript y TypeScript

El paquete ofrece entradas ESM y CommonJS con declaraciones TypeScript específicas para cada sistema de módulos.

**ESM (JavaScript/TypeScript):**
```js
import { PdfDocument, convertDocx } from "mi-conversor-pdf";
const doc = new PdfDocument({ title: "Informe" });
doc.heading("Hola", 1);
doc.save("informe.pdf");
```

**CommonJS:**
```js
const { PdfDocument, convertDocx } = require("mi-conversor-pdf");
const doc = new PdfDocument({ title: "Informe" });
doc.heading("Hola", 1);
doc.save("informe.pdf");
```

Ejemplo adicional: `ejemplos/usar-como-libreria.mjs`. `npm run build` genera ambas distribuciones y sus declaraciones. `npm test` también comprueba la resolución de tipos ESM (`.mts`) y CommonJS (`.cts`).

## Imágenes, cuadros y tablas

**Imágenes** — JPG (baseline y progresivo, RGB / gris / CMYK), PNG (normal, entrelazado, con transparencia y paleta), GIF y BMP. Los lectores PNG, GIF y BMP validan la estructura, dimensiones y límites de memoria (máximo 12 millones de píxeles); PNG comprueba CRC, orden y unicidad de chunks, profundidad de paleta y datos descomprimidos, GIF valida las tablas de color y el flujo LZW, y BMP verifica cabeceras, paletas y máscaras. El lector JPEG comprueba límites de segmentos, SOF/SOS, dimensiones y secuencias de perfiles ICC.
Las fotos con **perfil ICC incrustado** (Adobe RGB, Display P3, un CMYK de origen…) se convierten desde *su* perfil, no asumiendo sRGB.
Si no hay que cambiar de espacio de color, el JPEG se incrusta tal cual (sin recomprimir). La transparencia se conserva en PDF, PDF/A-2/3 y PDF/X-4,
y se aplana sobre blanco donde el estándar la prohíbe (PDF/A-1, PDF/X-1a, PDF/X-3).

**Cuadros** — cuadros de texto y formas de Word (rectángulo, rectángulo redondeado, elipse, línea) con relleno, borde y texto con formato (también en árabe/hebreo),
y **gráficos** de Word (columnas agrupadas y apiladas, líneas, áreas y circulares), más los gráficos y formas que dibujes por código (`barChart`, `groupedBarChart`,
`lineChart`, `pieChart`, `rect`, `ellipse`, `polygon`, `line`).

**Tablas** — anchos de columna, celdas combinadas horizontal y verticalmente, **tablas anidadas**, bordes por tabla y por celda (grosor y color), sombreado,
alineación vertical, altura de fila, **formato de primera fila y filas alternas de los estilos de tabla**, fila de encabezado repetida en cada página,
tablas de derecha a izquierda, continuación de filas altas y párrafos largos entre páginas, y continuidad de bordes en celdas combinadas verticalmente. También puedes crear tablas por código (`table`) o leerlas de un CSV.

## «CMYK real»: qué significa aquí y cómo comprobarlo

En los perfiles `cmyk` y `pdfx-*`:
- Ningún color queda en RGB: texto, formas, bordes, gráficos e imágenes salen en CMYK (o gris, que es válido en PDF/X).
- Las imágenes y colores RGB pasan por el **perfil ICC de tu imprenta** (intención de renderizado y compensación de punto negro configurables).
  Los CMYK JPEG ya preparados se incrustan sin tocar; si traen otro perfil CMYK distinto del de salida, se convierten de uno a otro.
- Negros y grises neutros del texto y los vectores usan **solo tinta negra (K)**, y el texto negro 100 % K se imprime en **sobreimpresión** (evita desregistros).
- `--verificar` (CLI) o `doc.report()` (código) muestran: operadores de color RGB/CMYK/gris, cada imagen con su perfil, **resolución efectiva (ppp)** (se evalúa antes del redondeo de presentación para no ocultar valores justo por debajo del umbral),
  **tinta total máxima** y las fuentes incrustadas, con avisos (resolución baja, RGB residual, tinta total > 330 %).

```bash
node dist/cli.js folleto.docx -f pdfx-4 --icc-cmyk FOGRA39L_coated.icc --condicion FOGRA39 --verificar --font Fuente.ttf
```
Esto se comprobó con una auditoría independiente (`qpdf` + `pdfimages`) sobre los 7 perfiles: 0 operadores RGB y 0 imágenes RGB en `cmyk` y `pdfx-*`.

## Qué convierte de Word (resto)

Estilos con herencia, negrita/cursiva/subrayado/tachado/color/tamaño/superíndice/subíndice/mayúsculas, alineación y justificado, sangrías (incluida francesa),
interlineado (múltiple, exacto, mínimo), espaciado entre párrafos (y contextual), listas con viñetas y numeradas, tabulaciones, saltos de página y de sección (continuos, siguiente columna, página par/impar) con **tamaño y orientación propios**, encabezados y pies por sección con variantes de **primera página y páginas pares**, además de campos **PAGE / NUMPAGES**, párrafos de derecha a izquierda (con la regla de Word por la que «izquierda» = «inicio»),
idioma por fragmento y título/autor.

**No convierte (se avisa por consola):** SmartArt y objetos incrustados, efectos de forma (sombras, degradados), imágenes EMF/WMF/SVG/TIFF/WebP, notas al pie, enlaces pulsables,
control de cambios (se muestra el texto vigente), campos distintos de PAGE/NUMPAGES. Los gráficos de barras horizontales se dibujan con columnas; no se dibujan
títulos de ejes ni etiquetas de datos.

## Idiomas (30)

Inglés, chino, español, francés, alemán, ruso, japonés, portugués, italiano, árabe, coreano, neerlandés, hindi, bengalí, urdu, turco, polaco, sueco, persa,
indonesio, vietnamita, griego, hebreo, ucraniano, rumano, checo, tailandés, danés, noruego y tamil.

Lo que se verificó, comparando con HarfBuzz (el motor de referencia usado por navegadores y LibreOffice):

| Escritura | Resultado de la comparación |
|---|---|
| Latina (con *kerning* y ligaduras), griega, cirílica, vietnamita | Anchos idénticos en las 5 muestras |
| Árabe, persa, urdu (unión de letras, vocales, lam-alef) | Anchos idénticos en las 4 muestras (con DejaVu Sans) |
| Hebreo (con puntos vocálicos) | Idéntico |
| Devanágari (hindi) | 29 de 29 palabras idénticas |
| Tamil | 19 de 19 palabras idénticas |
| Bengalí | 18 de 22 (3 con 7 milésimas de em de diferencia y 1 secuencia con ZWJ distinta) |
| Tailandés, chino, japonés, coreano | Verificados **visualmente** (no contra HarfBuzz) |

Decodificadores de imagen: JPEG (baseline y progresivo), PNG, GIF y BMP coinciden con Pillow (diferencia máxima 0 en PNG/GIF/BMP; ≤ 3 sobre 255 en JPEG).

El texto de los PDF se puede copiar y buscar en los 30 idiomas (se comprobó con `pdftotext`).

El ajuste de línea de palabras que no caben en el ancho disponible respeta los límites de grafema Unicode, para no separar marcas combinantes ni secuencias de caracteres que forman un único símbolo.

## Antes de comercializar

1. Cambia el nombre: `src/config.ts` (`PRODUCER`), `package.json` y `LICENSE.txt` (es una plantilla; tú decides las condiciones).
2. **Fuentes y perfiles ICC no incluidos**: cada uno tiene su licencia (ver `FUENTES.md`). El programa rechaza fuentes con `fsType` que prohíba incrustar.
3. **La conformidad debe comprobarse externamente.** La CI genera archivos de prueba y los valida con **veraPDF** para PDF/A-1b, PDF/A-2b y PDF/A-3b. Esta matriz comprueba fixtures concretos, no certifica todos los documentos posibles. PDF/X mantiene pruebas estructurales; la validación normativa externa requiere Acrobat Preflight o callas pdfToolbox.

## Validación normativa en CI

La tarea `PDF/A conformance (veraPDF)` genera un PDF de prueba con texto Unicode y DejaVu Sans incrustada por perfil y ejecuta el CLI oficial con `-f 1b`, `-f 2b` y `-f 3b`. La ejecución #49486585696 pasó los tres perfiles. En esa ejecución, los jobs de compilación y pruebas también pasaron en Node.js 18, 20, 22 y 24. Un código de salida distinto de cero hace fallar el job. La validación de PDF/X incluye fixtures con FOGRA39 CMYK, LUT A2B/B2A y texto Unicode. Además de `qpdf --check`, CI ejecuta `scripts/preflight-pdfx-structure.mjs` sobre los tres fixtures: resuelve el stream ICC referenciado por OutputIntent y verifica su tamaño declarado, firma `acsp`, espacio CMYK, PCS Lab/XYZ y diccionario `/N 4`; exige un único OutputIntent, identifica XMP/Info, comprueba contenido efectivo y la validez de los estados de sobreimpresión declarados, MediaBox y la relación TrimBox o ArtBox (con BleedBox opcional), fuentes incrustadas y restricciones de transparencia (máscaras, alpha, grupos y modos de fusión) en PDF/X-1a/3. Para PDF/X-1a también rechaza espacios y operadores RGB y exige `/GTS_PDFXVersion` en Info; los perfiles 2003 no utilizan `GTS_PDFXConformance`. Los controles negativos verifican el rechazo de `/Trapped` inválido, ICC con `/N 3` y TrimBox fuera de MediaBox. La ejecución #49488888008 completó correctamente compilación y pruebas en Node.js 18, 20, 22 y 24; generación de fixtures PDF/X con FOGRA39, `qpdf --check`, el preflight PDF/X y veraPDF para PDF/A-1b, PDF/A-2b y PDF/A-3b. Las ejecuciones #49491730613/#49491739182 validaron el rechazo de Helvetica Type1 no incrustada en apariencias /AP para PDF/X-1a, PDF/X-3 y PDF/X-4. En #49492904070/#49492911184 se añadió resolución de MediaBox y CropBox heredadas desde el árbol Catalog/Pages, validación geométrica por página y análisis de espacios de color dentro de los recursos de página y sus XObjects, patrones y máscaras. En #49493309366 (push) y #49493316635 (PR) pasó la auditoría de transparencia por página: opacidad, modos de fusión, soft masks y grupos de transparencia; PDF/X-4 conserva la máscara suave del fixture RGBA y PDF/X-1a/3 rechazan transparencias no permitidas. Los commits `a8dac09` y `2c112cc`, validados en #49494007758/#49494015287 y #49494334414/#49494342245, amplían la inspección a referencias indirectas de espacios de color, límites de alpha y recursos de apariencias de anotaciones (`/AP`), incluyendo color y transparencia. El commit `e2af924` añadió controles negativos para DeviceRGB y alpha parcial en apariencias; tras corregir el xref del fixture (`694a24a`), #49495498748 (push) y #49495509148 (PR) pasaron en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural. El commit `6ee98db` añadió pruebas de modos de fusión y límites alpha: `Multiply` se rechaza en PDF/X-1a/3 y se permite en PDF/X-4; alpha fuera de [0,1] se rechaza en todos. CI #49496254109 (push) y #49496262569 (PR) también pasó íntegramente. Este preflight propio es estructural y no sustituye un validador normativo: sigue pendiente Acrobat Preflight o callas pdfToolbox. No se declara certificación PDF/X.

## Requisitos del ICC de salida PDF/X

El constructor valida el encabezado ICC antes de crear el PDF/X: el perfil debe estar completo, tener firma `acsp`, clase de dispositivo de salida `prtr`, espacio CMYK y PCS Lab o XYZ. Un perfil CMYK de monitor no se acepta como OutputIntent. El `OutputConditionIdentifier` también debe ser texto no vacío. PDF/X no permite desactivar la gestión ICC ni convertir a un perfil CMYK distinto del ICC declarado en el OutputIntent. Durante la incorporación de imágenes, los perfiles ICC incrustados inválidos o incompatibles con los componentes de la imagen provocan un error en PDF/X; tampoco se ocultan los fallos de conversión ICC recurriendo silenciosamente a una conversión aproximada. En los perfiles PDF/A y PDF ordinarios se conserva el comportamiento tolerante previo.

El preflight del OutputIntent exige `/N 4` y comprueba la integridad del perfil CMYK incrustado. La entrada ICC `/Alternate` es opcional; cuando aparece, el preflight valida que describa un espacio de color válido de cuatro componentes, sin imponer que sea exclusivamente `/DeviceCMYK`. El lector ICC usado por el generador exige además que el tamaño declarado en la cabecera coincida exactamente con los bytes recibidos, por lo que no se incrustan perfiles con datos sobrantes ni declaraciones de tamaño truncadas.

## Validación PDF/X e ICC en CI

El preflight estructural también puede ejecutarse directamente con `npm run preflight:pdfx:structure` después de generar los fixtures mediante `node scripts/generate-pdfx-fixtures.mjs`; requiere `qpdf` y `python3`. En GitHub Actions, la validación PDF/X estructural se ejecuta ahora en el job independiente `PDF/X structural preflight (1a, 3 and 4)`, separado de la tarea veraPDF de PDF/A. La tarea licenciada de callas permanece como job adicional condicionado a la configuración del CLI, runner y perfiles KFPX; si esos recursos no están configurados, la validación normativa externa sigue pendiente.



El job opcional de callas usa `--analyze` para impedir fixups. El runner conserva en la salida los hallazgos y el resumen del perfil (no usa `--nohits` ni `--nosummary`), acepta únicamente códigos 0 —sin hallazgos— y 1 —solo informativos— y falla ante advertencias, errores o fallos de ejecución. Para probar el adaptador sin licencia se ejecuta `node --test test/pdfx-callas.test.js`, que simula los códigos 0, 2, 3 y 100 y verifica que los diagnósticos no se pierdan. El directorio de fixtures puede cambiarse con `PDFX_FIXTURE_DIRECTORY`; por defecto es `.tmp/pdfx`. Consulta la [documentación oficial de callas sobre procesamiento CLI](https://help.callassoftware.com/a/657645-processing) y sus [códigos de resultado](https://help.callassoftware.com/m/pdftoolbox/c/192208).

La tarea instala `colord-data`, analiza el perfil CMYK FOGRA39, ejecuta conversiones ICC y genera PDF/X-1a, PDF/X-3 y PDF/X-4 con OutputIntent e ICC incrustado. `qpdf --check` pasó para los tres fixtures PDF/X en CI #49394510391. Comprueba la estructura PDF, no sustituye un preflight normativo PDF/X.

## Limitaciones conocidas

- **Fuentes probadas.** Las pruebas se hicieron con DejaVu Sans, FreeSans, FreeSerif, Loma y Noto Sans CJK. Las fuentes Noto de árabe, devanágari, bengalí, tamil y
  tailandés **no estaban disponibles** en mi entorno: deberían funcionar, pero pruébalas. Las escrituras índicas requieren fuentes con etiquetas OpenType modernas
  (`dev2`, `bng2`, `tml2`); las fuentes antiguas (solo `deva`, `beng`, `taml`) no se soportan. Urdu en estilo **Nastaliq** y el posicionamiento cursivo árabe (GPOS tipo 3) no están implementados.
- **Gestión de color.** Conversión RGB↔CMYK con perfiles ICC (tablas LUT y matrices), interpolación tetraédrica y compensación de punto negro. Difiere de LittleCMS
  en ~1 nivel de media (sobre 255) y hasta ~30 en colores fuera de gamut (se verificó con sRGB y con un perfil tipo Adobe RGB de origen). **No limita la tinta total**: solo la informa.
  No hay *trapping* ni se conservan degradados vectoriales de Word.
- **Tamaño de archivo con CJK.** Las fuentes OpenType/CFF (Noto CJK) no se recortan de verdad: se vacían los glifos no usados, lo que comprime muy bien pero deja ~1 MB por fuente.
  Con fuentes TrueType (.ttf) el recorte es completo.
- Solo PDF/A nivel **B**. No hay justificado con kashida (árabe), guionización, texto vertical, ni emojis en color. El corte de línea sigue reglas básicas de Unicode
  (prohibición de empezar con signos de cierre / terminar con signos de apertura).

La revisión adicional de apariencias de anotaciones detectó y corrigió la omisión de grupos de transparencia declarados directamente en el Form XObject `/AP` (no en sus recursos). El commit `951a25d` agrega un fixture: PDF/X-1a y PDF/X-3 rechazan `/Group /S /Transparency` en la apariencia y PDF/X-4 lo permite. CI #49497258750 (push) y #49497268654 (PR) pasó en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X.

La inspección de apariencias también valida los grupos de transparencia declarados directamente en el Form XObject (`951a25d`): PDF/X-1a y X-3 los rechazan; PDF/X-4 los permite. Además, el commit `e4bc843` inspecciona operadores de pintura RGB directos (`rg`/`RG`) en streams `/AP`, incluso cuando el stream termina inmediatamente después del operador. El fixture confirma rechazo en PDF/X-1a y aceptación en PDF/X-3/4. CI #49498811072 (push) y #49498820680 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural.

El preflight también prueba de forma aislada la herencia del árbol de páginas: `/MediaBox` y `/CropBox` heredados desde `/Pages`, precedencia de un `/MediaBox` definido en `/Page` y ausencia de herencia para `/TrimBox`. El test sintético `testPageTreeBoxInheritance` pasó en CI #49500150392 (push) y #49500158488 (PR), junto con Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y los controles estructurales PDF/X.


### PDF/X: detección de funciones interactivas

El preflight estructural recorre los objetos indirectos del documento y rechaza diccionarios de acción PDF (incluidas JavaScript, URI, Launch, SubmitForm y otras acciones interactivas) y la presencia de `/AcroForm`. La inspección incluye objetos alcanzables desde anotaciones, árboles de nombres y acciones adicionales, no solo el catálogo. Se añaden controles negativos unitarios independientes para PDF/X-1a, PDF/X-3 y PDF/X-4.

Estas comprobaciones amplían el preflight propio, pero no sustituyen una validación normativa independiente ISO 15930. veraPDF publica perfiles para PDF/A y PDF/UA, no perfiles PDF/X; por tanto, su PASS de PDF/A no se presenta como evidencia PDF/X. La certificación de los fixtures PDF/X con un preflight comercial independiente continúa pendiente.


### Preflight normativo externo PDF/X con callas (opcional)

Se incorpora `npm run preflight:pdfx:callas` como integración local con callas pdfToolbox CLI. Requiere una instalación activada/licenciada y tres perfiles `.kfpx` de comprobación (no perfiles de conversión):

- `PDFTOOLBOX_CLI`: ruta absoluta al ejecutable pdfToolbox CLI.
- `PDFX_1A_PROFILE`: perfil KFPX de verificación PDF/X-1a.
- `PDFX_3_PROFILE`: perfil KFPX de verificación PDF/X-3.
- `PDFX_4_PROFILE`: perfil KFPX de verificación PDF/X-4.

El comando usa `--analyze` para desactivar las correcciones y no modificar los fixtures. También activa `--uncompressimg` para analizar el contenido de las imágenes y mejorar la detección de colorantes; esta opción puede aumentar el tiempo de ejecución. Los códigos callas 0 (sin hallazgos) y 1 (solo información) pasan; advertencias, errores, fallos de licencia y errores de ejecución fallan. Los perfiles de verificación pueden obtenerse o prepararse con callas; la herramienta y sus perfiles no se distribuyen en este repositorio y requieren licencia comercial. Ejemplo en PowerShell:

```powershell
$env:PDFTOOLBOX_CLI = "C:\Program Files\callas pdfToolbox CLI\pdfToolbox.exe"
$env:PDFX_1A_PROFILE = "C:\pdfx-profiles\Verify-PDFX-1a.kfpx"
$env:PDFX_3_PROFILE = "C:\pdfx-profiles\Verify-PDFX-3.kfpx"
$env:PDFX_4_PROFILE = "C:\pdfx-profiles\Verify-PDFX-4.kfpx"
npm run build
node scripts/generate-pdfx-fixtures.mjs
npm run preflight:pdfx:callas
```

La integración queda preparada, pero no se afirma que haya sido ejecutada: el repositorio/runner actual no dispone de la instalación licenciada ni de los perfiles KFPX externos. El preflight estructural propio continúa siendo complementario, no certificación ISO 15930.


### PDF/X: tintas planas, sobreimpresión y máscaras de imagen

El preflight estructural inspecciona los espacios `/Separation` y `/DeviceN`, sus colorantes, tint transforms y atributos `/NChannel` (solo PDF/X-4). Comprueba además que cada nombre de tinta plana conserve el mismo espacio alternativo y tint transform en todo el documento, resolviendo referencias indirectas reales. Valida `/OP`, `/op` y `/OPM` en los estados gráficos que estén presentes; no exige `/GSov` cuando el documento no declara sobreimpresión. La opción `overprintBlackText` controla si el generador aplica sobreimpresión al texto negro 100 % K. Para imágenes XObject verifica dimensiones, `/BitsPerComponent`, `/ImageMask`, `/Mask`, `/SMask` y `/SMaskInData`. También rechaza PostScript XObjects en los tres perfiles y grupos de transparencia de página fuera de PDF/X-4. Los controles de apariencia `/AP`, acciones interactivas, formularios y cajas de página forman parte de la batería. Son comprobaciones estructurales, no certificación normativa independiente.


**Última ejecución CI verificada:** PR run [#49516640247](https://github.com/CMarcos12/desarrollo2/actions/runs/49516640247) completó PASS en Node.js 18, 20, 22 y 24; veraPDF PDF/A-1b/2b/3b, `qpdf --check` y preflight estructural de PDF/X-1a, PDF/X-3 y PDF/X-4 también pasaron. El job callas quedó omitido porque no hay runner con licencia y perfiles KFPX configurados. El resultado valida los fixtures y controles automatizados propios; no constituye certificación normativa independiente ISO 15930.


### Estado ampliado del preflight PDF/X — 15-12-2026

El preflight estructural comprueba ahora, además de Catalog/OutputIntent/ICC/XMP/Info/cajas/fuentes, acciones y formularios, espacios de color según el OutputIntent CMYK, ICCBased `/N` (1/3/4), tintas `/Separation` y `/DeviceN`, consistencia de alternativos y tint transforms de cada Separation repetida, sobreimpresión `/OP`/`/op`/`/OPM`/`/GSov`, máscaras `/ImageMask`/`/Mask`/`/SMask`, anotaciones fuera de TrimBox/ArtBox, archivos incrustados, streams externos, LZW, imágenes alternativas, curvas de transferencia, PostScript XObjects y restricciones de capas/transparencia por perfil. PDF/X-1a/3 rechazan grupos de transparencia; PDF/X-4 los admite. DeviceRGB directo se rechaza en los tres perfiles porque el OutputIntent de los fixtures generados es CMYK; los espacios gestionados Lab/CalRGB/ICCBased RGB se tratan según el perfil.

**Estado de CI:** en el run PR #49511186887, Node.js 18/20/22/24, generación de fixtures, veraPDF PDF/A-1b/2b/3b y `qpdf --check` finalizaron correctamente. El preflight estructural llegó a validar los tres fixtures base, pero el test de apariencias falló al localizar el objeto Page en el QDF. Se corrigió el escape del patrón de referencias QDF y se simplificó la extracción del ICC usando el objeto real resuelto desde el JSON de qpdf; la nueva ejecución debe confirmar ambas correcciones. La integración callas sigue pendiente de binario/licencia y perfiles KFPX externos; no se declara certificación PDF/X.


### CI verificada — PR run #49512061244

- Node.js 18, 20, 22 y 24: PASS (compilación y pruebas).
- Generación de fixtures PDF/A y PDF/X: PASS.
- veraPDF PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS.
- `qpdf --check` en los tres fixtures PDF/X: PASS.
- Preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4: PASS; también pasan los controles negativos independientes de metadatos, ICC, cajas, fuentes, transparencia, DeviceRGB, apariencias, anotaciones, archivos incrustados, LZW, transfer curves, capas, tintas planas, tint transforms, sobreimpresión y máscaras.
- El job de callas quedó omitido por falta del CLI licenciado y perfiles KFPX. Por ello, este PASS no equivale a certificación independiente ISO 15930; el estado de los tres perfiles sigue siendo «preflight estructural automatizado aprobado, preflight normativo externo pendiente».


### PDF/X-4: alcance de las restricciones en anotaciones no imprimibles — 15-12-2026

El preflight distingue las apariencias de anotaciones no imprimibles (flag `/F` sin el bit `Print`) de los elementos de impresión. Para PDF/X-4, los recursos utilizados exclusivamente por esas apariencias no activan las restricciones de incrustación de fuentes ni las reglas de color de los elementos imprimibles; se conservan las comprobaciones de estructura de imagen y los límites semánticos PDF de alpha `[0,1]`. Las apariencias de anotaciones imprimibles siguen sujetas a las comprobaciones de color y fuentes. Los fixtures incrementales ahora usan explícitamente `/F 0` para los casos no imprimibles.

La cobertura negativa confirma que PDF/X-4 admite DeviceRGB, transparencia, grupos y modos de fusión en apariencias no imprimibles, y sigue rechazando alpha fuera de rango. PDF/X-1a y PDF/X-3 conservan sus controles restrictivos existentes. La clasificación de `/F` tiene pruebas para el valor predeterminado, el flag Print y flags malformados. La ejecución [#49512922487](https://github.com/CMarcos12/desarrollo2/actions/runs/49512922487) pasó en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight PDF/X. El job callas sigue omitido por falta de licencia/perfiles KFPX; no se declara certificación independiente ISO 15930.


### PDF/X: sobreimpresión declarada, no obligatoria — 15-12-2026

El preflight valida los tipos de `/OP` y `/op` (booleanos) y el rango de `/OPM` (0 o 1) en cada ExtGState presente, incluidos recursos anidados. No impone un recurso `/GSov` ni exige activar sobreimpresión en todas las páginas: el estándar no convierte esa preferencia de producción en una condición universal, y el generador expone la opción `overprintBlackText` para que el usuario decida. Se añade una regresión que confirma que un documento sin estados de sobreimpresión es aceptado, mientras que los valores malformados siguen siendo rechazados.

CI PR [#49513977090](https://github.com/CMarcos12/desarrollo2/actions/runs/49513977090): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural de los tres perfiles. callas sigue omitido por falta de licencia/perfiles KFPX; no se declara certificación ISO 15930.


### PDF/X: validación XMP real y versión efectiva — 15-12-2026

El preflight lee los bytes del stream `/Metadata` referenciado por el Catalog y analiza el XML/RDF real con `python3` y la biblioteca estándar `xml.etree.ElementTree`. Rechaza XML malformado, DTD/ENTITY, raíces que no sean `x:xmpmeta`, ausencia de `rdf:RDF` e identificación `GTS_PDFXVersion` ausente/duplicada/inconsistente. Comprueba el esquema Adobe `pdfx` en X-1a/X-3 y el esquema `pdfxid` en X-4; rechaza `GTS_PDFXConformance` en los tres perfiles soportados y permite que PDF/X-4 omita el diccionario `/Info`. El preflight también valida `/Catalog /Version` cuando existe, porque esa entrada puede cambiar la versión efectiva respecto de la cabecera; no permite que supere PDF 1.4 en X-1a/X-3 ni PDF 1.6 en X-4. El parser XML es una comprobación estructural y no sustituye Acrobat Preflight/callas.

CI PR [#49516640247](https://github.com/CMarcos12/desarrollo2/actions/runs/49516640247): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X-1a/3/4, incluidos los controles de XMP y versión de Catalog. callas continúa omitido por falta de CLI licenciado y perfiles KFPX; no se declara certificación normativa ISO 15930. El preflight requiere `python3` además de `qpdf`; no añade dependencias de ejecución a la biblioteca TypeScript.


### PDF/X/PDF-A: protección de caracteres XML en XMP — 15-12-2026

La generación ahora rechaza explícitamente caracteres de control no permitidos por XML 1.0 en los campos de metadatos que se incorporan a XMP (Title, Author, Subject, Keywords y Creator). Esto evita emitir paquetes XMP malformados cuando los metadatos proceden de documentos de entrada. Los caracteres XML válidos siguen escapándose en el texto. Se agregaron pruebas para los cinco campos y para el escape de `&`, `<` y `>`.

CI PR [#49516640247](https://github.com/CMarcos12/desarrollo2/actions/runs/49516640247): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X-1a/3/4. callas continúa omitido por falta de CLI licenciado y perfiles KFPX; no se declara certificación normativa ISO 15930.


### PDF/X: integridad de la tabla de etiquetas ICC — 15-12-2026

El preflight estructural valida ahora la estructura interna del perfil ICC de salida, no solo su firma `acsp`, clase `prtr`, espacio CMYK y PCS. Comprueba versiones ICC v2/v4, que la tabla de etiquetas quepa dentro del tamaño declarado, firmas de etiqueta imprimibles y únicas, offsets alineados a 4 bytes, tamaños mínimos, límites de cada bloque y ausencia de solapamientos parciales (se permite compartir exactamente el mismo bloque de datos). Se incluyen controles negativos sintéticos para tabla truncada, firmas duplicadas, offsets desalineados y referencias fuera del perfil. Esta inspección verifica integridad estructural ICC; no sustituye la validación colorimétrica ni un preflight normativo independiente PDF/X.


### PDF/X: validación de streams de fuentes incrustadas — 15-12-2026

El preflight refuerza la inspección de programas tipográficos: `/FontFile`, `/FontFile2` y `/FontFile3` deben resolver a streams incrustados con longitud declarada positiva. Para fuentes Type3, cada entrada de `/CharProcs` debe resolver a un stream y su longitud debe ser un entero no negativo; se admite longitud cero para glifos vacíos (por ejemplo, espacios). Se agregan pruebas unitarias para referencias que no son streams, longitudes ausentes y programas estándar vacíos. Esta comprobación estructural no sustituye la evaluación de tablas internas del formato de fuente ni la validación normativa externa.


### PDF/X: validación de máscaras color-key de imágenes — 15-12-2026

El preflight comprueba ahora que las máscaras /Mask basadas en rangos contienen exactamente dos límites por componente del espacio de color de la imagen. Los límites deben ser enteros, estar dentro del rango representable por /BitsPerComponent y mantener el mínimo menor o igual al máximo. Se resuelven espacios básicos DeviceGray/RGB/CMYK, alias de recursos, ICCBased, Indexed, Separation y DeviceN. Se agregan regresiones para máscaras válidas de gris/RGB y casos inválidos por cantidad de límites, rango, orden y valores fraccionarios. Esta validación es estructural y no reemplaza un preflight normativo independiente.


El control de imágenes también verifica las máscaras stencil indirectas: deben ser imágenes `/ImageMask true`, de un bit, sin `/ColorSpace` y con las mismas dimensiones que la imagen enmascarada. Se añadieron fixtures negativos para dimensiones discordantes y ColorSpace indebido.


El control de sobreimpresión también exige que `/OPM` esté representado como valor numérico entero 0 o 1; no se aceptan cadenas numéricas, aunque puedan convertirse a número. Se añadió una regresión negativa para `/OPM` textual.


### PDF/X: validación de tint transforms exponenciales — 15-12-2026

El preflight ya no convierte `/FunctionType` desde cadenas: exige un entero PDF entre 0, 2, 3 y 4. Para funciones exponenciales (tipo 2), valida `/Domain` como pares finitos estrictamente crecientes, `/N` como exponente numérico positivo y `/C0`/`/C1` como vectores finitos de igual dimensión (aplicando los valores predeterminados definidos por PDF cuando se omiten). Se agregaron controles negativos para tipo textual, exponente nulo, vectores incompatibles y dominio invertido. Es una comprobación estructural parcial del tint transform; las funciones tipo 0, 3 y 4 aún requieren validación específica de sus parámetros y streams, y sigue siendo necesario el preflight externo independiente.


### PDF/X: validación de tint transforms — 15-12-2026

El preflight comprueba ahora los parámetros estructurales de las funciones de tintas planas. Para FunctionType 0 exige un stream muestreado, /Domain y /Range válidos, /Size por dimensión, /BitsPerSample admitido y coherencia de /Encode y /Decode cuando aparecen. Para FunctionType 3 valida el intervalo de entrada, la relación entre /Functions, /Bounds y /Encode, y analiza recursivamente las subfunciones con límite de profundidad. Para FunctionType 4 exige /Range y un stream calculador. Se refuerzan además los intervalos de entrada de FunctionType 2 y 3. Las regresiones cubren streams ausentes, /Size ausente y límites fuera del dominio. La comprobación de streams tipo 4 no interpreta aún el programa PostScript calculador ni prueba equivalencia matemática; el preflight externo PDF/X sigue pendiente.


### Funciones de transferencia de tintas planas
El preflight estructural comprueba parámetros de funciones PDF Type 0, 2, 3 y 4; en las funciones stitching (Type 3) también comprueba que las subfunciones tengan una entrada y dimensiones de salida coherentes. La comprobación Type 4 sigue siendo estructural: no ejecuta ni interpreta su programa PostScript. Estas verificaciones no equivalen a un preflight PDF/X normativo independiente.


### FunctionType 4: validación sintáctica del programa calculador
El preflight lee el stream decodificado de las funciones calculadoras y valida el tamaño máximo, cantidad de tokens, operadores reconocidos, literales numéricos finitos y balance/profundidad de procedimientos. Se rechazan valores que desbordan la representación numérica finita (por ejemplo, `1e999`). Es una comprobación sintáctica acotada; no ejecuta el programa ni demuestra ausencia de errores de pila, tipos o resultados fuera de rango. La validación PDF/X normativa independiente sigue siendo necesaria.

El control de FunctionType 0 también calcula el tamaño mínimo del stream muestreado a partir de `/Size`, `/Range` y `/BitsPerSample`, y rechaza datos truncados; aplica un límite de 64 MiB a la lectura del stream. Esto no evalúa la interpolación ni reemplaza un validador PDF/X independiente.


### Coherencia de tint transforms Separation/DeviceN
El preflight comprueba que `/Domain` tenga una entrada por colorante (una para Separation) y que la cantidad de componentes de salida del tint transform coincida con el espacio de color alternativo. Para FunctionType 3, la aridad puede derivarse de sus subfunciones cuando `/Range` no está presente. Se añadieron fixtures positivos/negativos para incompatibilidades de entrada y salida. Esta comprobación es estructural; no evalúa numéricamente la función ni sustituye la certificación PDF/X.


### PDF/X: arrays indirectos en tint transforms
El preflight resuelve los parámetros de funciones PDF Type 0, 2 y 3 aunque estén almacenados como objetos indirectos, incluidos arrays (`/Domain`, `/Range`, `/Size`, `/Encode`, `/Decode`, `/Bounds`, `/Functions`, `/C0`, `/C1`) y valores escalares (`/FunctionType`, `/BitsPerSample`, `/Order`, `/N`). Los fixtures cubren Type 0 y Type 2 con referencias indirectas. Esto evita rechazar estructuras PDF válidas por su forma de almacenamiento; no implica ejecución matemática de las funciones ni sustituye un preflight normativo independiente.


### PDF/X: rangos de salida en tint transforms
Cuando una función PDF Type 2 o Type 3 declara `/Range`, el preflight comprueba ahora que sea un array de pares numéricos finitos y que cada límite inferior sea menor que el superior. Se agregan controles negativos para rangos invertidos y degenerados. `/Range` sigue siendo obligatorio en Type 0 y Type 4. Esta validación de parámetros no ejecuta las funciones ni sustituye un validador PDF/X independiente.


### PDF/X: límites degenerados y funciones Type 3 unitarias
La validación de `/Domain` y `/Range` respeta la regla del PDF Reference de que cada par puede tener límites iguales. También admite una función Type 3 con una sola subfunción y `/Bounds []`, caso permitido por la especificación. Para stitching con varias subfunciones se mantienen las comprobaciones de particiones ordenadas y dentro del dominio. Se añadieron fixtures positivos y negativos para estos límites.


### PDF/X: validación de muestras Type 0 con referencias indirectas
El cálculo del tamaño esperado del stream muestreado usa ahora los valores ya resueltos de `/Size`, `/Range` y `/BitsPerSample`. Esto evita confundir una referencia indirecta con el array de dimensiones. La regresión incluye parámetros indirectos y bytes de muestra suficientes; la ejecución CI posterior es la que confirma el resultado.


### PDF/X: dimensión de salida Type 2
Para funciones exponenciales PDF Type 2, si `/Range` está presente, su cantidad de pares debe coincidir con la dimensión común de `/C0` y `/C1`. Se añadió una regresión negativa para una función escalar con un `/Range` de dos componentes. La clave `/Range` continúa siendo opcional para este tipo de función.


### PDF/X: exponentes Type 2 y restricciones del dominio
El preflight acepta exponentes `/N` negativos cuando el intervalo `/Domain` excluye el cero, y exponentes no enteros cuando el dominio es no negativo. `/N` debe ser numérico y finito. Se incorporan regresiones positivas y negativas para estas condiciones, evitando rechazar funciones válidas por exigir erróneamente `/N > 0`.


### PDF/X: validación adicional de cabeceras ICC
El control estructural del perfil ICC de OutputIntent también comprueba el rendering intent (valores 0–3) y que los bytes reservados de la cabecera sean cero. Hay fixtures negativos específicos para ambos defectos.


### PDF/X: límites de funciones Type 3 y exponente Type 2
La validación Type 3 permite límites `/Bounds` en los extremos de `/Domain`, según PDF 32000-1, y mantiene el orden estrictamente creciente. Un dominio degenerado solo se admite con una única subfunción. En Type 2, `/N = 0` es aceptado como exponente numérico finito. Hay regresiones positivas y negativas para estos casos.


### Integridad de tags ICC
Además de la tabla de tags y sus offsets, el preflight verifica la firma de tipo y los cuatro bytes reservados de cada bloque de datos ICC. Se rechazan cabeceras de tipo con bytes reservados no nulos.


### Corrección del reconocimiento de firmas ICC
Se corrigió un falso rechazo detectado por CI: las firmas de tipo válidas de los tags ICC ahora se comparan con el rango ASCII imprimible correcto. La comprobación de los bytes reservados se mantiene activa.


### FunctionType 2: tipo de dato del exponente
El preflight exige que `/N` sea un valor numérico PDF finito; no convierte cadenas numéricas en números. La batería incluye un caso negativo para `/N` como cadena y casos válidos para exponentes enteros, fraccionarios, cero y negativos cuando el dominio lo permite.


### Longitud de streams de fuentes
El preflight exige que `/Length` sea un entero numérico PDF seguro, no una cadena numérica ni un valor fraccionario. La regla se aplica al valor ya resuelto, por lo que también cubre longitudes indirectas.


### PDF/X: cardinalidad de fuentes Type0
El preflight exige que `/DescendantFonts` sea un array con exactamente un diccionario CIDFont (`/CIDFontType0` o `/CIDFontType2`). Se rechazan arrays vacíos, arrays con varios descendientes y valores que no sean arrays. La regla se acompaña de fixtures sintéticos positivos y negativos. Es una comprobación estructural y no sustituye el preflight normativo independiente.


### PDF/X: Encoding obligatorio en fuentes Type0
El preflight exige que cada fuente Type0 incluya `/Encoding` con un nombre CMap o una referencia indirecta a un stream CMap. En los streams incrustados también comprueba los contadores, códigos hexadecimales, rangos de codespace/CID y límites de CID. Se añaden fixtures positivos y negativos para estas estructuras. La comprobación no evalúa semánticamente todos los mappings ni sustituye un validador normativo PDF/X.

### XMP `pdf:Trapped` synchronization

PDF/X output now writes the `pdf:Trapped` XMP property alongside the `/Trapped` Info entry. The structural preflight requires exactly one Boolean XMP value and verifies that it matches the Info dictionary, preventing metadata disagreement. This also satisfies the additional Kura check-mode finding observed on PDF/X-4 fixtures.

### XMP `xmpMM:DocumentID`

PDF/X output now includes a UUID-form `xmpMM:DocumentID` generated once per document. The same 128-bit identifier supplies the PDF trailer `/ID`, avoiding independent identifiers that could drift. The structural preflight validates one canonical UUID URI per PDF/X metadata packet; malformed, missing or duplicated identifiers are rejected.

### XMP Media Management identity fields

PDF/X metadata now carries all three XMP Media Management identity properties: UUID `xmpMM:DocumentID`, UUID `xmpMM:InstanceID`, and non-empty `xmpMM:VersionID`. Document and instance identifiers are generated separately; the PDF trailer `/ID` uses the instance identifier. The preflight rejects missing, duplicated or malformed identity properties.

### XMP rendition metadata

The PDF/X XMP Media Management packet also includes a non-empty `xmpMM:RenditionClass` (`default`). The preflight requires exactly one rendition class, alongside the document/instance UUIDs and version identifier.

### Respeto de licencias de fuentes OpenType

La incrustación interpreta los indicadores `OS/2 fsType`: rechaza fuentes con incrustación restringida o solo bitmap; respeta `0x0100` (no subsetting) incrustando el programa completo y generando `CIDToGIDMap` contra los GID originales. `/CIDSet` solo se emite cuando se ha creado un subconjunto y el perfil lo requiere. Las caras TTC con restricción de no-subsetting se extraen a un SFNT independiente, conservando sus tablas y glifos (se omite DSIG porque la firma del contenedor deja de ser válida al reconstruirlo).

### Tintas planas (Separation)

La API exporta `spotColor(name, alternateCmyk, tint, { overprint })`. Los colores planos se conservan como espacios PDF `/Separation` con función de tinta Type 2 y color alternativo DeviceCMYK; no se convierten silenciosamente en proceso CMYK. Los nombres se codifican como PDF Names, se rechazan definiciones contradictorias del mismo colorante y el informe de preflight cuenta operadores `scn/SCN`. `overprint: true` activa el estado de sobreimpresión para relleno y trazo.

### Tintas multicanal DeviceN

La API exporta `deviceNColor(names, alternatesCmyk, tints, { overprint })` para conservar dos a ocho colorantes como un espacio `/DeviceN`. Genera un tint transform Type 4 con una suma CMYK alternativa con recorte al rango permitido (fallback de visualización; las tintas siguen siendo colorantes independientes en el PDF), conserva cada cobertura y permite sobreimpresión. Rechaza nombres duplicados, cantidades desalineadas y alternativos/tintes inválidos.

## Activar el preflight normativo independiente con callas

El job `pdfx-callas-independent` se ejecuta en un runner propio con etiquetas `self-hosted, linux, x64`; no utiliza el runner hospedado de GitHub porque callas pdfToolbox requiere licencia y perfiles KFPX instalados. Para habilitarlo, configura estas **variables del repositorio** (son rutas locales del runner, no secretos):

- `PDFTOOLBOX_CLI`: ruta absoluta al ejecutable de callas pdfToolbox CLI.
- `PDFX_1A_PROFILE`: ruta absoluta al perfil KFPX de PDF/X-1a.
- `PDFX_3_PROFILE`: ruta absoluta al perfil KFPX de PDF/X-3.
- `PDFX_4_PROFILE`: ruta absoluta al perfil KFPX de PDF/X-4.

El runner debe tener callas instalado, la licencia activada y los tres perfiles accesibles para el usuario del servicio de GitHub Actions. El script comprueba que cada ruta exista y ejecuta `--analyze` sin fixups, por lo que no modifica los fixtures. Acepta los códigos 0 (sin hallazgos) y 1 (solo informativos); los códigos 2/3 y los fallos de ejecución hacen fallar el job. Si falta cualquiera de las cuatro variables, GitHub marca el job como **skipped**: en ese estado no existe evidencia de preflight normativo independiente callas. Kura 1.4.1 y el preflight estructural continúan ejecutándose en CI, pero no sustituyen esa validación licenciada.


### Validación de versión PDF

El preflight estructural comprueba la cabecera binaria `%PDF-x.y` antes de procesar el documento y exige la versión exacta de cada perfil (1.4 para PDF/X-1a:2003 y PDF/X-3:2003; 1.6 para PDF/X-4). También valida por separado la posible sobrescritura `/Version` del Catalog: el nombre debe tener sintaxis PDF válida y no puede superar el máximo del perfil. La comparación numérica rechaza minor versions ambiguas de varios dígitos. Se incluyen controles negativos de cabecera ausente/malformada/incompatible y de `/Version` de Catalog malformado o fuera del perfil.


### Validación estricta de diccionarios y recursos PDF/X

El preflight no trata arrays, escalares ni cadenas como diccionarios PDF. Comprueba el tipo de Catalog, Info (obligatorio en X-1a/X-3 y opcional pero válido si existe en X-4), OutputIntent y diccionario ICC. Los recorridos de color, formularios, imágenes, transparencia y apariencias de anotación rechazan recursos /Resources malformados en lugar de omitirlos. Se incluyen negativos sintéticos para cada recorrido. Estas pruebas fortalecen la validación estructural; no sustituyen el preflight PDF/X normativo independiente de callas.


### Grupos de transparencia y apariencias de anotación

En PDF/X, los diccionarios /Group de página y de apariencias se comprueban como diccionarios PDF y deben declarar /S /Transparency. PDF/X-1a y PDF/X-3 rechazan grupos de transparencia; PDF/X-4 permite los grupos admitidos por su perfil. El diccionario /AP de cada anotación también debe tener forma de diccionario, y no se omiten estructuras malformadas.


### Grupos de transparencia anidados

Los diccionarios /Group en Form XObjects y patrones se validan como diccionarios de grupo de transparencia con /S /Transparency. Los grupos de transparencia siguen estando permitidos únicamente en PDF/X-4; PDF/X-1a y PDF/X-3 los rechazan. Los recursos malformados no se saltan.

### PDF/X: validación de diccionarios de apariencia de anotaciones — 16-12-2026

El preflight valida ahora que cada diccionario `/AP` incluya la apariencia normal `/N`, que sus entradas opcionales `/R` y `/D` tengan una estructura válida y que cada apariencia sea un Form XObject indirecto con `/BBox` finito y de área positiva. Si se utiliza una matriz `/Matrix`, debe contener seis números finitos. Los estados de apariencia también se recorren y validan individualmente. Se agregan controles positivos y negativos para apariencias normales, estados, entradas ausentes, streams de tipo incorrecto y cajas malformadas. Esta comprobación estructural complementa las inspecciones ya existentes de fuentes, color, imágenes y transparencia dentro de las apariencias; no sustituye el preflight normativo independiente.

### PDF/X: área imprimible de anotaciones y BleedBox — 16-12-2026

El preflight determina el área que debe evitar cada anotación usando `BleedBox` cuando está definido y, en su ausencia, `TrimBox` o `ArtBox`. Las anotaciones `/PrinterMark` deben quedar fuera de `TrimBox`/`ArtBox`; `/TrapNet` está exenta de la restricción de ubicación. Las anotaciones ordinarias deben quedar completamente fuera de `BleedBox` (o de `TrimBox`/`ArtBox` si no existe `BleedBox`). Se valida también la geometría de `BleedBox` antes de usarla. Los fixtures sintéticos comprueban anotaciones ordinarias dentro del sangrado, PrinterMark/TrapNet en el sangrado y PrinterMark dentro del área de corte. Esta ampliación aplica las restricciones de ubicación de anotaciones y no constituye por sí sola certificación ISO 15930.

### PDF/X: OutputIntents adicionales de otros estándares — 16-12-2026

El preflight ya no impone que el array `/OutputIntents` contenga un único elemento total. Valida cada entrada como diccionario `/Type /OutputIntent` con `/S` de tipo nombre, exige exactamente una entrada `/GTS_PDFX` y permite que coexistan OutputIntents de otros estándares (por ejemplo, PDF/A). También rechaza la duplicación de la entrada PDF/X. Esta distinción evita falsos rechazos de documentos que declaran conformidad simultánea, sin relajar la validación del OutputIntent PDF/X requerido.

La suite de OutputIntents incluye también controles para una segunda entrada malformada: el preflight rechaza objetos adicionales que no sean diccionarios `/Type /OutputIntent`, además de rechazar más de una entrada `/GTS_PDFX`.


### PDF/X: excepción de ubicación para TrapNet — 16-12-2026

Se corrigió el tratamiento de `/TrapNet`: ISO 15930 la excluye de la restricción de ubicación aplicable a anotaciones ordinarias. `/PrinterMark` sigue debiendo quedar fuera de `TrimBox`/`ArtBox`, mientras que las demás anotaciones deben quedar fuera de `BleedBox` cuando existe. Se agregó una regresión que sitúa una anotación `/TrapNet` dentro de `TrimBox` y verifica que el preflight no la rechace por ubicación.

La regresión de ubicación de anotaciones se ejecuta ahora para PDF/X-1a, PDF/X-3 y PDF/X-4: anotación ordinaria dentro de BleedBox rechazada, PrinterMark dentro del sangrado aceptada, PrinterMark dentro de TrimBox rechazada y TrapNet dentro de TrimBox aceptada por su excepción de ubicación.

### Preflight de anotaciones: estructura de diccionario y Rect indirecto — 16-12-2026

El array `/Annots` debe contener exclusivamente referencias que resuelvan a diccionarios PDF de anotación; los escalares, arrays y referencias a objetos no diccionario se rechazan explícitamente. `/Rect` se resuelve antes de validar su geometría, por lo que se admiten arrays indirectos válidos y se rechazan referencias indirectas malformadas. La regla se aplica en el recorrido de los tres perfiles PDF/X.


### Serialización de números PDF
El escritor rechaza NaN, infinitos y magnitudes que requerirían notación exponencial, que no pertenece a la gramática de números reales PDF. Los valores se redondean a tres decimales sin overflow intermedio; la suite incluye pruebas de límites y valores no finitos.


### Validación de gestión de color ICC
Las conversiones ICC validan en tiempo de ejecución la intención de renderizado (`perceptual`, `relative`, `saturation` o `absolute`), el tipo de compensación de punto negro y la dimensión/rango de los vectores de entrada PCS y dispositivo. Las entradas inválidas se rechazan explícitamente en lugar de continuar con una LUT o curva potencialmente incorrecta.


### Preflight CMYK y cobertura PDF/A
El preflight informa cuando la conversión RGB→CMYK se realizó sin perfiles ICC y mediante un respaldo aproximado. Los fixtures PDF/A de CI incluyen ahora dos páginas, texto Unicode y gráficos vectoriales para PDF/A-1b, PDF/A-2b y PDF/A-3b.


### CSV
La entrada CSV admite campos entrecomillados, delimitadores dentro de campos, comillas dobles escapadas y celdas multilínea. Las estructuras de comillas inválidas se rechazan con línea y columna en lugar de convertirse silenciosamente en una tabla incorrecta.


### DOCX: numeración de listas
Se respetan los reinicios de numeración `w:startOverride` y las redefiniciones de nivel `w:lvl` por instancia de lista. Los valores inválidos se notifican mediante advertencias.

La numeración multinivel DOCX también respeta `w:lvlRestart`, incluidos los niveles configurados para no reiniciarse al avanzar el nivel superior.

La CI valida fixtures PDF/A-1b/2b/3b con veraPDF y los perfiles PDF/X-1a/3/4 con preflight estructural independiente; estas verificaciones cubren fixtures concretos y no equivalen a certificación universal de documentos.

La numeración DOCX admite reglas multinivel `w:lvlRestart` y numeración legal `w:isLgl`, respetando la herencia y las redefiniciones por instancia.

La importación DOCX reconoce también los marcadores `hex`, `none`, `decimalEnclosedCircle`, `decimalEnclosedParen`, `decimalEnclosedFullstop` y `decimalFullWidth`. Los formatos Unicode encerrados usan glifos precompuestos para 1–20 y recurren al número decimal fuera de ese rango. El lector ICC valida la pendiente y la continuidad monótona en el umbral de las curvas paramétricas con tramo lineal, y conserva una copia privada de los perfiles para impedir mutaciones externas tras el parseo. El motor PDF también captura una copia de la fecha de creación para mantener estables los metadatos XMP/Info y las fechas de archivos asociados.

Los niveles DOCX con `numFmt=none` omiten el marcador completo, sin conservar puntuación literal residual.


## DOCX: protección frente a numeración OOXML ambigua
El lector de `numbering.xml` detecta identificadores repetidos en definiciones abstractas, niveles, instancias y redefiniciones por instancia. Conserva la primera definición válida, omite las colisiones posteriores y añade advertencias; las instancias que apuntan a una definición abstracta inexistente también se descartan. Así se evita que el orden de los nodos sobrescriba silenciosamente los contadores y marcadores de listas. Las pruebas cubren duplicados y referencias huérfanas.


### Validación del directorio ICC
El lector valida también la sintaxis de cada firma del directorio de etiquetas: deben ser cuatro caracteres ASCII imprimibles. Los bytes de control y los bytes fuera de ASCII se rechazan explícitamente, en lugar de propagarse como nombres de etiquetas desconocidos.


### Conversión ICC de grises RGB en CMYK/PDF/X
Cuando hay una transformación ICC activa, los colores RGB neutros de texto y vectores también se convierten mediante el perfil RGB de origen y el perfil CMYK de destino. La asignación directa a tinta K queda limitada al modo de fallback sin transformación ICC; no debe confundirse con una conversión colorimétrica gestionada.


En la conversión DOCX, las combinaciones verticales de tabla (`w:vMerge`) reconocen los valores OOXML `restart` y `continue`; valores desconocidos se notifican como advertencia y no se interpretan como una continuación válida.


### Seguridad de numeración DOCX
El lector de listas OOXML limita los niveles `w:ilvl` al rango estándar 0..8 y descarta niveles abstractos inválidos. Esto evita asignaciones de contadores dispersas y excesivas al convertir documentos DOCX no confiables.


### Secciones PDF y numeración DOCX
- La creación de secciones valida primero las dimensiones, márgenes, orientación y columnas para evitar cambios parciales si las opciones son inválidas.
- Las secciones nuevas iniciadas después de contenido multicolumna recuperan los márgenes de página completos.
- Los niveles DOCX `w:ilvl` malformados (negativos, fraccionarios o fuera del rango 0..8) se ignoran con advertencia; los documentos con niveles válidos mantienen su numeración.


## Secciones PDF: orientación heredada y regresión de página vacía — 16/12/2026
- Si `section()` no especifica `landscape`, conserva la orientación activa de la sección/documento. Un valor explícito `true` o `false` la reemplaza.
- La prueba de sección confirma que el motor reutiliza la página inicial vacía; ahora inserta contenido antes de exigir que la nueva sección agregue una página, preservando la semántica existente.
- CI #1306 falló en los cuatro Node por una expectativa incorrecta del test (`pageCount` esperaba 2 en una página todavía vacía); no fue un fallo de compilación. La nueva revisión debe validar la corrección del test y la orientación heredada.


## Validación de tablas PDF — 16/12/2026
- `PdfDocument.table()` valida estructura de filas/cabeceras, tamaño de fuente, relleno, coordenada X, ancho total y pesos de columnas antes de iniciar el diseño.
- Rechaza pesos no finitos/no positivos, cantidad de pesos distinta del número de columnas, sumas desbordadas y columnas cuyo ancho no supera el doble del relleno.
- Pruebas negativas verifican que una tabla inválida no mueve el cursor ni agrega páginas; se conserva una prueba positiva de renderizado.


### Integridad UTF-8 en documentos DOCX
Las partes de texto de un paquete ZIP se decodifican como UTF-8 estricto. Si una entrada contiene secuencias de bytes malformadas, el lector la rechaza en vez de sustituir silenciosamente caracteres por U+FFFD y alterar texto, relaciones o metadatos.

## Validación del perfil de salida ICC en PDF/X
La validación del perfil ICC CMYK asociado al OutputIntent comprueba también su clase ICC: debe ser `prtr` (output device). Que un perfil tenga cuatro canales CMYK no basta para identificar una condición de impresión válida; perfiles de monitor, escáner y otras clases se rechazan. La comprobación se acompaña de regresiones negativas por clase y una prueba de continuidad hacia la validación de las etiquetas obligatorias.


La validación ICC distingue entre el perfil de destino de CMYK estricto genérico y el perfil OutputIntent de PDF/X. La clase `prtr` se exige en PDF/X; la ruta CMYK estricta mantiene su diagnóstico específico para perfiles de destino no válidos.


## Corrección de tipo en validación ICC PDF/X — 16/12/2026
- La CI #49787205268 y la ejecución de documentación #49787253896 detectaron un error TypeScript: `this.spec.pdfx` es un identificador de perfil (`"1a" | "3" | "4"`), no un booleano. La llamada a `validatePdfxOutputProfile` ahora recibe `Boolean(this.spec.pdfx)`, conservando la exigencia `prtr` solo para PDF/X.
- La compilación se detenía antes de ejecutar las pruebas en Node.js 18/20/22/24; los jobs de preflight fueron omitidos por dependencia. La corrección se publica para nueva CI; todavía no se considera aprobada.


## Validación CI tras corregir el tipo de la bandera PDF/X — 16/12/2026
- La ejecución [#49787806264](https://github.com/CMarcos12/desarrollo2/actions/runs/49787806264), sobre el commit `26184055c28ee17c11b5124990e491626ae72e84`, terminó con éxito: Node.js 18/20/22/24 PASS (150/150 pruebas en cada versión), preflight estructural PDF/X-1a/X-3/X-4 PASS, Kura 1.4.1 PASS (tres positivos con cero hallazgos y tres negativos rechazados) y veraPDF PDF/A PASS.
- callas pdfToolbox fue omitido por falta de CLI licenciado, perfiles KFPX y runner self-hosted. Kura es un contraste adicional, no sustituye el preflight normativo independiente; no se declara certificación ISO 15930.
- Después de esa ejecución se publicó `cf388fa7e93747e56bcb924a23c86ba0476e2c77`, que actualiza la distribución ESM/CommonJS generada. Esa revisión posterior requiere su propia ejecución de CI; el PASS citado corresponde al commit anterior y no se extrapola automáticamente al nuevo HEAD.


### Integridad del escritor PDF

El escritor de bajo nivel valida los números de objeto y los tipos de cuerpo al asignar objetos. Antes de construir el archivo, comprueba que las referencias de catálogo e información existan y que el identificador del trailer tenga los 16 bytes requeridos. Estas comprobaciones fallan de forma explícita en lugar de producir referencias PDF incompletas.

## Dirección obligatoria de LUT ICC mAB/mBA

El lector ICC comprueba que las etiquetas `A2B*` usen el tipo `mAB ` y las etiquetas `B2A*` el tipo `mBA `. Esto también se valida cuando ambos espacios tienen el mismo número de canales (por ejemplo RGB), caso en el que la comprobación de dimensiones por sí sola no detecta una transformación invertida. Se añadieron regresiones negativas para ambas direcciones.

## Tipos de LUT ICC no reconocidos

Una etiqueta de transformación LUT presente (`A2B*`/`B2A*`) con un tipo de datos distinto de los formatos admitidos (`mft1`, `mft2`, `mAB ` o `mBA `) se rechaza explícitamente. No se interpreta como etiqueta ausente ni se sustituye silenciosamente por la LUT de otra intención de renderizado. Las regresiones construyen perfiles con `A2B1`/`B2A1` de tipo desconocido y `A2B0`/`B2A0` válidos, y comprueban que ambas direcciones fallen en lugar de recurrir a otra LUT.

## Validación CI de LUT ICC desconocidas — 2026-12-16

- Se rechazan firmas de tipo LUT desconocidas en etiquetas `A2B*` y `B2A*` presentes, en vez de omitirlas y recurrir a otra intención. Las regresiones cubren ambas direcciones con una LUT alternativa válida.
- GitHub Actions [#49811268590](https://github.com/CMarcos12/desarrollo2/actions/runs/49811268590): 167 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/X-3/X-4 PASS; Kura 1.4.1 aceptó los tres fixtures positivos con cero hallazgos y rechazó los tres negativos con un hallazgo por perfil.
- callas pdfToolbox se omitió por falta de CLI/licencia/perfiles KFPX y runner self-hosted. Kura no sustituye la certificación normativa independiente; no se declara certificación ISO 15930.

## ICC mBA: término de traslación afín con PCS Lab — 16/12/2026

- Se añadió una regresión que modifica el término de traslación `m[9]` de la matriz mBA y comprueba que la CLUT recibe el PCS transformado, con salida CMYK finita y normalizada.
- Prueba: `test/smoke.test.js`; commit `4915f1f883ae1adef9828eab05ecb3e76d34b5b4`.
- La ejecución CI asociada todavía no está disponible; el cambio permanece pendiente de build, suite Node.js 18/20/22/24 y preflight PDF/A/PDF/X. No se extrapolan resultados anteriores.

## PDF/X preflight: límite de ejecución externa — 16/12/2026

- Los runners de Kura y callas ahora aplican un timeout duro de proceso de 180 segundos por fixture (configurable mediante `PDFX_PREFLIGHT_TIMEOUT_MS`, entre 1 y 600000 ms). Esto evita que un CLI externo bloqueado deje la verificación indefinidamente pendiente; el timeout se informa como fallo de ejecución y no como hallazgo de conformidad.
- Se añadieron pruebas de integración con ejecutables de prueba que se quedan bloqueados, comprobando que ambos runners terminan el proceso y conservan el diagnóstico `ETIMEDOUT`.
- Archivos: `scripts/preflight-pdfx-kura.mjs`, `scripts/preflight-pdfx-callas.mjs`, `test/pdfx-kura.test.js`, `test/pdfx-callas.test.js`.
- También se amplió la regresión ICC mBA/PCS Lab para comprobar por separado las tres traslaciones de la matriz sobre los tres ejes de entrada a la CLUT: `test/smoke.test.js`.
- Commits de implementación y pruebas: `1f3aad68206ff9c8b5c1633bb34c363baa271119`, `61c051c9fdeb7eff7ddb7f0e28e2cf8cefc44c53`, `542c1a06e9c7350293d6c9a1a8e4ea00f9ed8433`, `01d6e0b7e7e2e14ec1cd33ccbd6110e6394fe25c`, `555cb130b4abcb896560a1106823bcea3a594ce8`.
- CI de este nuevo HEAD pendiente. No se marca el test como aprobado hasta que termine la ejecución completa.

## Verificación completa tras el endurecimiento de los runners PDF/X — 16/12/2026

- HEAD de código probado: `9788c50138f10da611c39e6fb4f6d06b09bd417e`.
- GitHub Actions run [#49867561730](https://github.com/CMarcos12/desarrollo2/actions/runs/49867561730): SUCCESS.
- Matriz Node.js 18/20/22/24: PASS. La suite incluye 190 pruebas en el runner Node 18, sin fallos.
- Preflight PDF/X estructural para X-1a, X-3 y X-4: PASS; qpdf: PASS; Kura 1.4.1: PASS en fixtures positivos y negativos.
- veraPDF PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS.
- callas pdfToolbox independiente: SKIPPED por ausencia de CLI licenciado, perfiles KFPX y runner self-hosted; no se declara conformidad normativa independiente PDF/X ni certificación ISO 15930.
- Los runners Kura/callas limitan ahora cada ejecución externa a 180 segundos por defecto y aceptan `PDFX_PREFLIGHT_TIMEOUT_MS` entre 1 y 600000 ms. Pruebas de timeout, diagnóstico ETIMEDOUT y límites inválidos incluidas.
- La prueba ICC mBA con PCS Lab verifica las tres traslaciones independientes de la matriz antes de la CLUT.
