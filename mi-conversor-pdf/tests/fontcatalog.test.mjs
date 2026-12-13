import test from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync,
  rmSync, statSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FontCatalog } from "../dist/fontcatalog.js";

const sourceFont = [
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
  "/usr/share/fonts/opentype/noto/NotoSans-Regular.ttf",
].find(existsSync);

test("ignora metadatos de caché que intentan redirigir la carga a otro archivo", {
  skip: !sourceFont && "No hay una fuente TrueType de prueba instalada en este sistema",
}, () => {
  const root = mkdtempSync(join(tmpdir(), "mi-conversor-font-cache-"));
  const previousTmp = process.env.TMPDIR;
  try {
    const fonts = join(root, "fonts");
    mkdirSync(fonts);
    const fontPath = join(fonts, "fixture.ttf");
    copyFileSync(sourceFont, fontPath);
    const stat = statSync(fontPath);
    const cachePath = join(root, "mi-conversor-fuentes-v1.json");
    writeFileSync(cachePath, JSON.stringify({
      [fontPath]: {
        size: stat.size,
        mtime: Math.round(stat.mtimeMs),
        entries: [{
          file: "/etc/passwd",
          index: 0,
          family: "InjectedFamily",
          style: "Regular",
          bold: false,
          italic: false,
        }],
      },
    }));
    process.env.TMPDIR = root;

    const catalog = new FontCatalog({ dirs: [fonts], system: false });
    assert.equal(catalog.has("InjectedFamily"), false);
    assert.ok(catalog.families.length > 0);
    assert.equal(catalog.files, 1);
  } finally {
    if (previousTmp === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previousTmp;
    rmSync(root, { recursive: true, force: true });
  }
});

test("un caché JSON válido sintácticamente pero con raíz null no bloquea el catálogo", {
  skip: !sourceFont && "No hay una fuente TrueType de prueba instalada en este sistema",
}, () => {
  const root = mkdtempSync(join(tmpdir(), "mi-conversor-font-cache-null-"));
  const previousTmp = process.env.TMPDIR;
  try {
    const fonts = join(root, "fonts");
    mkdirSync(fonts);
    copyFileSync(sourceFont, join(fonts, "fixture.ttf"));
    writeFileSync(join(root, "mi-conversor-fuentes-v1.json"), "null");
    process.env.TMPDIR = root;

    const catalog = new FontCatalog({ dirs: [fonts], system: false });
    assert.ok(catalog.families.length > 0);
    assert.equal(catalog.files, 1);
  } finally {
    if (previousTmp === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previousTmp;
    rmSync(root, { recursive: true, force: true });
  }
});
