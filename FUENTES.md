# Fuentes recomendadas por idioma

El programa **no incluye fuentes** (cada una tiene su propia licencia). Descarga las que necesites; las de la familia
**Noto** (Google) y **Liberation/DejaVu** tienen licencias libres (OFL / Bitstream Vera) que permiten incrustarlas en PDF.
El programa se niega a usar una fuente que prohíba la incrustación (campo `fsType`).

| Idiomas | Fuente sugerida (archivo) | Estado de prueba |
|---|---|---|
| Inglés, español, francés, alemán, portugués, italiano, neerlandés, turco, polaco, sueco, danés, noruego, indonesio, rumano, checo, vietnamita | Noto Sans / DejaVu Sans / Liberation Sans (.ttf) | Verificado con DejaVu Sans |
| Ruso, ucraniano, griego | Noto Sans / DejaVu Sans | Verificado con DejaVu Sans |
| Árabe, persa | Noto Sans Arabic / Noto Naskh Arabic / DejaVu Sans | Verificado con DejaVu Sans |
| Urdu | Noto Naskh Arabic (o Noto Nastaliq Urdu) | Verificado con FreeSerif; Nastaliq **no** probado |
| Hebreo | Noto Sans Hebrew / DejaVu Sans | Verificado con DejaVu Sans |
| Hindi | Noto Sans Devanagari | Verificado con FreeSans (etiqueta `dev2`) |
| Bengalí | Noto Sans Bengali | Verificado con FreeSans (etiqueta `bng2`) |
| Tamil | Noto Sans Tamil | Verificado con FreeSans (etiqueta `tml2`) |
| Tailandés | Noto Sans Thai | Verificado con Loma (.otf) |
| Chino, japonés, coreano | Noto Sans CJK (.otf/.ttc): `NotoSansCJK-Regular.ttc` | Verificado (índices: 0 = japonés, 1 = coreano, 2 = chino simplificado) |

Uso con varias fuentes (la primera que tenga el carácter se usa; `@zh`, `@ja`, `@ko` eligen la variante CJK por idioma):

```bash
node dist/cli.js informe.docx -f pdfa-2b --font NotoSans-Regular.ttf --font-bold NotoSans-Bold.ttf \
  --fallback "NotoSansArabic-Regular.ttf,NotoSansDevanagari-Regular.ttf,NotoSansCJK-Regular.ttc#2@zh,NotoSansCJK-Regular.ttc#0@ja,NotoSansCJK-Regular.ttc#1@ko"
```
