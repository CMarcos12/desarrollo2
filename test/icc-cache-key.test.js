import test from "node:test";
import assert from "node:assert/strict";
import { buildIccTransformCacheKey } from "../dist/document.js";

test("ICC transform cache key: determinista para el mismo par de perfiles", () => {
  const source = Buffer.from([1, 2, 3, 4]);
  const destination = Buffer.from([5, 6, 7]);
  const first = buildIccTransformCacheKey(source, destination, "relative", true);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(buildIccTransformCacheKey(source, destination, "relative", true), first);
});

test("ICC transform cache key: delimita los perfiles y evita ambigüedad de concatenación", () => {
  // Both pairs have the same raw concatenation (01 02 03), but represent
  // different source/destination profile boundaries and must never alias.
  const first = buildIccTransformCacheKey(Buffer.from([1]), Buffer.from([2, 3]), "relative", true);
  const second = buildIccTransformCacheKey(Buffer.from([1, 2]), Buffer.from([3]), "relative", true);
  assert.notEqual(first, second);
});

test("ICC transform cache key: distingue orden, rendering intent y BPC", () => {
  const source = Buffer.from([10, 20]);
  const destination = Buffer.from([30, 40]);
  const baseline = buildIccTransformCacheKey(source, destination, "relative", true);
  assert.notEqual(buildIccTransformCacheKey(destination, source, "relative", true), baseline);
  assert.notEqual(buildIccTransformCacheKey(source, destination, "perceptual", true), baseline);
  assert.notEqual(buildIccTransformCacheKey(source, destination, "relative", false), baseline);
});

test("ICC transform cache key: rechaza entradas que no sean buffers", () => {
  assert.throws(() => buildIccTransformCacheKey("rgb", Buffer.alloc(0), "relative", true), /Buffer/);
  assert.throws(() => buildIccTransformCacheKey(Buffer.alloc(0), null, "relative", true), /Buffer/);
});
