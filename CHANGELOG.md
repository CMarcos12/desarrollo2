# Registro de cambios

## Trabajo en curso — 2026-12-14

### Endurecimiento del lector ZIP/OOXML
- Se validan los límites del directorio central y del registro EOCD, incluido el comentario final.
- Se rechazan archivos ZIP multidisco, ZIP64, entradas cifradas, nombres duplicados y tamaños de entrada excesivos.
- Se contrasta cada cabecera local con su entrada central y se comprueban tamaños descomprimidos y CRC-32.
- La descompresión DEFLATE queda limitada al tamaño declarado para reducir el riesgo de bombas ZIP.
- Se amplían las pruebas con contenedores ZIP válidos, CRC alterado, truncamiento y offsets inválidos.

### Alcance
- La suite npm test compila TypeScript y ejecuta pruebas Node.js nativas.
- Estas comprobaciones endurecen el contenedor; no equivalen a validar todas las variantes ZIP/OOXML.
- No se declara conformidad PDF/A o PDF/X general por estas pruebas.

### Resultado CI de la tanda
- Compilación TypeScript y 10 pruebas automatizadas correctas en Node.js 18, 20, 22 y 24.
- Auditoría npm: 0 vulnerabilidades reportadas en la instalación verificada.
