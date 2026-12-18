import test from "node:test";
import assert from "node:assert/strict";
import { parsePdfCidCMap, parsePdfToUnicodeCMap } from "../dist/pdf-cmap.js";
const base = `/CIDInit /ProcSet findresource begin
begincmap
1 begincodespacerange
<00> <FF>
endcodespacerange
`;
test("ToUnicode CMap decodes bfchar entries and UTF-16BE surrogate pairs", () => {
  const cmap = parsePdfToUnicodeCMap(base + `2 beginbfchar
<01> <0041>
<02> <D83DDE00>
endbfchar endcmap`);
  assert.equal(cmap.decode(Buffer.from([1, 2])), "A😀");
  assert.equal(cmap.mappings.size, 2);
});
test("ToUnicode CMap expands sequential bfrange destinations", () => {
  const cmap = parsePdfToUnicodeCMap(base + `1 beginbfrange
<10> <12> <0061>
endbfrange endcmap`);
  assert.equal(cmap.decode(Buffer.from([0x10, 0x11, 0x12])), "abc");
});
test("ToUnicode CMap supports explicit bfrange destination arrays", () => {
  const cmap = parsePdfToUnicodeCMap(base + `1 beginbfrange
<20> <22> [<0041> <03A9> <4E2D>]
endbfrange endcmap`);
  assert.equal(cmap.decode(Buffer.from([0x20, 0x21, 0x22])), "AΩ中");
});
test("ToUnicode CMap uses the longest matching source code length", () => {
  const cmap = parsePdfToUnicodeCMap(`begincmap
2 begincodespacerange
<00> <7F>
<8100> <81FF>
endcodespacerange
2 beginbfchar
<41> <0041>
<8101> <03A9>
endbfchar endcmap`);
  assert.equal(cmap.decode(Buffer.from([0x41, 0x81, 0x01])), "AΩ");
});
test("ToUnicode CMap rejects malformed ranges, duplicate codes and invalid UTF-16BE", () => {
  const malformed = [
    base + `1 beginbfchar <01> <0G> endbfchar endcmap`,
    base + `1 beginbfchar <01> <0041> <01> <0042> endbfchar endcmap`,
    base + `1 beginbfrange <03> <01> <0041> endbfrange endcmap`,
    base + `1 beginbfchar <01> <D800> endbfchar endcmap`,
    `begincmap 1 begincodespacerange <00> <FF> endcodespacerange`
  ];
  for (const input of malformed) assert.throws(() => parsePdfToUnicodeCMap(input), /CMap PDF inválido/);
});
test("ToUnicode CMap enforces input and mapping limits", () => {
  assert.throws(() => parsePdfToUnicodeCMap(base + `1 beginbfchar <01> <0041> endbfchar endcmap`, { maxEntries: 0 }), /límites del CMap/);
  assert.throws(() => parsePdfToUnicodeCMap(base + `1 beginbfchar <01> <0041> endbfchar endcmap`, { maxInputBytes: 8 }), /límite de entrada/);
  assert.throws(() => parsePdfToUnicodeCMap(base + `1 beginbfrange <00> <FF> <0041> endbfrange endcmap`, { maxEntries: 8 }), /límite de entradas/);
});

test("ToUnicode CMap ignores comments and rejects mappings outside codespace ranges", () => {
  const withComment = `begincmap
% begincodespacerange text inside a comment is ignored
1 begincodespacerange <00> <7F> endcodespacerange
1 beginbfchar <41> <0041> endbfchar
endcmap`;
  assert.equal(parsePdfToUnicodeCMap(withComment).decode(Buffer.from([0x41])), "A");
  const outside = `begincmap
1 begincodespacerange <00> <7F> endcodespacerange
1 beginbfchar <80> <0041> endbfchar
endcmap`;
  assert.throws(() => parsePdfToUnicodeCMap(outside), /fuera de los codespace/);
});

test("ToUnicode CMap follows PDF odd-nibble hexadecimal string padding", () => {
  const cmap = parsePdfToUnicodeCMap(`begincmap
1 begincodespacerange <A0> <A0> endcodespacerange
1 beginbfchar <A> <0041> endbfchar
endcmap`);
  assert.equal(cmap.decode(Buffer.from([0xA0])), "A");
});


test("CID encoding CMap decodes cidchar and sequential cidrange mappings", () => {
  const cmap = parsePdfCidCMap(`begincmap
2 begincodespacerange
<00> <7F>
<8100> <81FF>
endcodespacerange
1 begincidchar
<41> 7
endcidchar
1 begincidrange
<8101> <8103> 100
endcidrange
endcmap`);
  assert.deepEqual(cmap.decode(Buffer.from([0x41, 0x81, 0x01, 0x81, 0x02, 0x81, 0x03])), [7, 100, 101, 102]);
  assert.equal(cmap.mappings.size, 4);
});

test("CID encoding CMap inherits codespaces and mappings while local mappings override the base", () => {
  const baseCMap = parsePdfCidCMap(`begincmap
1 begincodespacerange <00> <FF> endcodespacerange
2 begincidchar <41> 7 <42> 8 endcidchar
endcmap`);
  const child = parsePdfCidCMap(`begincmap
2 begincidchar <41> 9 <43> 10 endcidchar
endcmap`, { baseCMap });
  assert.deepEqual(child.decode(Buffer.from([0x41, 0x42, 0x43])), [9, 8, 10]);
  assert.equal(child.mappings.size, 3);
  assert.throws(() => parsePdfCidCMap(`begincmap endcmap`, { baseCMap, maxEntries: 1 }),
    /CMap CID base supera el límite de asignaciones/);
});

test("CID encoding CMap rejects malformed counts, duplicate codes and invalid CID ranges", () => {
  const malformed = [
    `begincmap 1 begincodespacerange <00> <FF> endcodespacerange
2 begincidchar <01> 1 endcidchar endcmap`,
    `begincmap 1 begincodespacerange <00> <FF> endcodespacerange
2 begincidchar <01> 1 <01> 2 endcidchar endcmap`,
    `begincmap 1 begincodespacerange <00> <FF> endcodespacerange
1 begincidchar <01> 65536 endcidchar endcmap`,
    `begincmap 1 begincodespacerange <00> <FF> endcodespacerange
1 begincidrange <01> <02> 65535 endcidrange endcmap`,
    `begincmap 1 begincodespacerange <00> <7F> endcodespacerange
1 begincidchar <80> 1 endcidchar endcmap`
  ];
  for (const input of malformed) assert.throws(() => parsePdfCidCMap(input), /CMap PDF inválido/);
});

test("CID encoding CMap enforces input and expansion limits", () => {
  const input = `begincmap 1 begincodespacerange <00> <FF> endcodespacerange
1 begincidrange <00> <FF> 0 endcidrange endcmap`;
  assert.throws(() => parsePdfCidCMap(input, { maxInputBytes: 8 }), /límite de entrada/);
  assert.throws(() => parsePdfCidCMap(input, { maxEntries: 8 }), /límite de asignaciones/);
  assert.throws(() => parsePdfCidCMap(input, { maxEntries: 0 }), /límites del CMap CID/);
});


test("CID encoding CMap indexes overlapping codespaces without rejecting covered codes", () => {
  const cmap = parsePdfCidCMap(`begincmap
2 begincodespacerange
<10> <20>
<18> <30>
endcodespacerange
2 begincidchar
<17> 7
<2F> 9
endcidchar endcmap`);
  assert.deepEqual(cmap.decode(Buffer.from([0x17, 0x2f])), [7, 9]);
});
