import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../dist/csv.js";

test("CSV parser enforces configurable input, record, column and cell limits", () => {
  assert.deepEqual(parseCsv("a,b\n1,2", {
    maxInputLength: 7,
    maxRows: 2,
    maxColumns: 2,
    maxCellLength: 1,
  }), [["a", "b"], ["1", "2"]]);

  assert.throws(() => parseCsv("abc", { maxInputLength: 2 }), /longitud máxima/);
  assert.throws(() => parseCsv("a,b", { maxColumns: 1 }), /máximo de columnas/);
  assert.throws(() => parseCsv('"ab"', { maxCellLength: 1 }), /longitud máxima/);
  assert.throws(() => parseCsv("a\n\n", { maxRows: 1 }), /máximo de registros/);
});

test("CSV parser counts blank physical records against its work limit", () => {
  assert.deepEqual(parseCsv("\n\n", { maxRows: 2 }), []);
  assert.throws(() => parseCsv("\n\n", { maxRows: 1 }), /máximo de registros/);
});

test("CSV parser validates limit options and runtime input types", () => {
  for (const value of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => parseCsv("a", { maxRows: value }), /Límite CSV inválido/);
  }
  assert.throws(() => parseCsv("a", null), /opciones CSV/);
  assert.throws(() => parseCsv(42), /debe ser una cadena/);
});
