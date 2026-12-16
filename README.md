## BMP V5: espacios de color explícitos

El decodificador acepta `LCS_sRGB`, `LCS_WINDOWS_COLOR_SPACE` (definido por Windows como sRGB) y perfiles ICC `PROFILE_EMBEDDED`. Solo consulta los offsets de perfil cuando el tipo declara un perfil incrustado o enlazado; para los espacios sRGB los ignora según la especificación. Rechaza perfiles enlazados y espacios calibrados o desconocidos mientras no exista una conversión colorimétrica implementada para ellos. Así evita interpretar silenciosamente esos píxeles como sRGB.

## JPEG: perfiles ICC

Los perfiles ICC fragmentados en segmentos APP2 se reconstruyen por número de secuencia. Si la secuencia está incompleta, duplicada o malformada, el JPEG se rechaza en lugar de convertirse silenciosamente bajo una suposición de perfil de origen.

## BMP V5 e ICC

Las imágenes BMP con `BITMAPV5HEADER` pueden incluir perfiles ICC incrustados. MIConversorPDF extrae esos perfiles y los utiliza como origen en las conversiones gestionadas; los perfiles vinculados a rutas externas se rechazan para mantener la conversión autocontenida y reproducible.

## PNG: perfiles ICC incrustados

Los chunks `iCCP` se validan antes de exponer sus datos: el nombre del perfil debe cumplir los límites del formato y la compresión debe ser zlib válida. Un perfil presente pero dañado se rechaza en lugar de ignorarse y convertir la imagen bajo una suposición de color incorrecta.

## JPEG: límite de memoria del decodificador

El decodificador raster JPEG limita a 180 MiB el pico combinado estimado de coeficientes DCT, planos de muestras IDCT y salida intercalada. El presupuesto se comprueba antes de reservar los arrays, teniendo en cuenta el padding introducido por los factores de muestreo y no solo las dimensiones visibles.


## PNG: presupuesto agregado de memoria del decodificador

El decodificador PNG limita a 128 MiB el pico estimado de memoria simultánea. Antes de concatenar IDAT e inflar el raster calcula los buffers de datos comprimidos, datos descomprimidos, imagen filtrada, pasada temporal Adam7 y salidas de color/alfa. El control se aplica además del límite de 12 millones de píxeles y evita que una imagen RGBA válida por dimensiones desencadene una reserva de memoria excesiva.

## GIF: límites del descriptor de imagen

El decodificador valida que cada cuadro esté contenido dentro del lienzo lógico declarado por el GIF. Los descriptores con desplazamientos o dimensiones que desbordan el lienzo se rechazan en lugar de recortarse silenciosamente.

## GIF: presupuesto de memoria y cuadros entrelazados

El decodificador limita a 96 MiB la memoria estimada de la imagen GIF (lienzo RGB/alfa, índices LZW, datos comprimidos y paleta). Los subbloques comprimidos de imagen tienen un límite previo de 24 MiB, antes de concatenarlos. El recorrido de las cuatro pasadas de entrelazado se realiza en streaming, sin crear un array de posiciones de fila proporcional a la altura del cuadro.

## Texto enriquecido y gestión ICC CMYK

En el modo CMYK con gestión ICC estricta, los colores de fondo de fragmentos de texto, los rellenos de glifos, el falso negrita y las decoraciones de subrayado y tachado se serializan mediante los mismos operadores ICCBased que los vectores. La suite comprueba que los valores de los canales coinciden con la transformación del perfil de salida y que no quedan operadores RGB.

## GIF: extensiones sin copia de memoria

Los subbloques de extensiones GIF que no se necesitan para decodificar el primer cuadro (por ejemplo, comentarios) se recorren directamente sobre el buffer de entrada. Se evita concatenar en memoria payloads que se descartan, manteniendo la detección de bloques truncados y terminadores ausentes.


## PNG: validación de resolución física

El chunk `pHYs` se valida antes de interpretar la resolución: debe tener exactamente nueve bytes y declarar una unidad reconocida (sin unidad o metros). Los metadatos malformados se rechazan tanto en la lectura de información como en la decodificación, en vez de descartarse silenciosamente.

 
## PNG: gestión del espacio sRGB

El chunk `sRGB` se valida (longitud, intent de representación, unicidad y orden) y se convierte en un perfil ICC sRGB generado por el proyecto cuando no existe un `iCCP` de mayor prioridad. Así, la conversión CMYK gestionada utiliza una fuente colorimétrica explícita en vez de tratar esos píxeles como RGB sin perfil. También se validan la estructura y los dominios de `gAMA` y `cHRM`: solo se convierten con el perfil sRGB generado cuando ambos contienen exactamente los valores sRGB definidos por PNG. Si describen otra condición colorimétrica sin perfil ICC, se rechazan explícitamente hasta implementar esa transformación. El chunk `cICP`, de prioridad superior en PNG Third Edition, también se rechaza hasta implementar su interpretación; no se ignora ni se sustituye por un perfil de menor prioridad. En imágenes grises, el chunk sRGB usa un perfil ICC Gray con la curva sRGB, no un perfil RGB incompatible.
