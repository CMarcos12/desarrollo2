## JPEG: límite de memoria del decodificador

El decodificador raster JPEG limita a 180 MiB el pico combinado estimado de coeficientes DCT, planos de muestras IDCT y salida intercalada. El presupuesto se comprueba antes de reservar los arrays, teniendo en cuenta el padding introducido por los factores de muestreo y no solo las dimensiones visibles.


## PNG: presupuesto agregado de memoria del decodificador

El decodificador PNG limita a 128 MiB el pico estimado de memoria simultánea. Antes de concatenar IDAT e inflar el raster calcula los buffers de datos comprimidos, datos descomprimidos, imagen filtrada, pasada temporal Adam7 y salidas de color/alfa. El control se aplica además del límite de 12 millones de píxeles y evita que una imagen RGBA válida por dimensiones desencadene una reserva de memoria excesiva.

## GIF: límites del descriptor de imagen

El decodificador valida que cada cuadro esté contenido dentro del lienzo lógico declarado por el GIF. Los descriptores con desplazamientos o dimensiones que desbordan el lienzo se rechazan en lugar de recortarse silenciosamente.

## GIF: presupuesto de memoria y cuadros entrelazados

El decodificador limita a 96 MiB la memoria estimada de la imagen GIF (lienzo RGB/alfa, índices LZW, datos comprimidos y paleta). Los subbloques comprimidos de imagen tienen un límite previo de 24 MiB, antes de concatenarlos. El recorrido de las cuatro pasadas de entrelazado se realiza en streaming, sin crear un array de posiciones de fila proporcional a la altura del cuadro.
