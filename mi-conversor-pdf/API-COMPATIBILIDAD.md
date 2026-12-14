# Compatibilidad de módulos

MiConversorPDF publica dos puntos de entrada construidos desde el mismo código TypeScript.

## JavaScript ESM

```js
import { PdfDocument, convertDocx } from "mi-conversor-pdf";

const pdf = new PdfDocument();
const bytes = pdf.toBuffer();
```

## JavaScript CommonJS

```js
const { PdfDocument, convertDocx } = require("mi-conversor-pdf");

const pdf = new PdfDocument();
const bytes = pdf.toBuffer();
```

## TypeScript

El campo `exports` selecciona declaraciones según el modo de resolución:
- ESM: `dist/index.d.ts`.
- CommonJS: `dist/cjs/index.d.cts`.

Esto permite que TypeScript distinga correctamente los tipos de un paquete ESM cuando se consume mediante `import` o mediante `require` con resolución moderna de Node.

## Distribución y compilación

- `dist/`: salida ESM y declaraciones `.d.ts`.
- `dist/cjs/`: salida CommonJS con extensiones `.cjs` y declaraciones `.d.cts`.
- `npm run build`: compila ambos formatos.
- `npm test`: ejecuta la suite principal y una prueba de interoperabilidad que importa el paquete por su nombre, usando los dos caminos condicionales.

La salida CommonJS se genera en cada build; no se mantiene como una copia manual del código ESM.
