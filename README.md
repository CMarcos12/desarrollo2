## JPEG: límite de memoria del decodificador

El decodificador raster JPEG limita a 180 MiB el pico combinado estimado de coeficientes DCT, planos de muestras IDCT y salida intercalada. El presupuesto se comprueba antes de reservar los arrays, teniendo en cuenta el padding introducido por los factores de muestreo y no solo las dimensiones visibles.


## PNG: presupuesto agregado de memoria del decodificador

El decodificador PNG limita a 128 MiB el pico estimado de memoria simultánea. Antes de concatenar IDAT e inflar el raster calcula los buffers de datos comprimidos, datos descomprimidos, imagen filtrada, pasada temporal Adam7 y salidas de color/alfa. El control se aplica además del límite de 12 millones de píxeles y evita que una imagen RGBA válida por dimensiones desencadene una reserva de memoria excesiva.

## GIF: límites del descriptor de imagen

El decodificador valida que cada cuadro esté contenido dentro del lienzo lógico declarado por el GIF. Los descriptores con desplazamientos o dimensiones que desbordan el lienzo se rechazan en lugar de recortarse silenciosamente.
