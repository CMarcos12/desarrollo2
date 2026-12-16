## JPEG: límite de memoria del decodificador

El decodificador raster JPEG limita a 180 MiB el pico combinado estimado de coeficientes DCT, planos de muestras IDCT y salida intercalada. El presupuesto se comprueba antes de reservar los arrays, teniendo en cuenta el padding introducido por los factores de muestreo y no solo las dimensiones visibles.

