import test from "node:test";
import assert from "node:assert/strict";
import { parsePdfToUnicodeCMap } from "../dist/pdf-cmap.js";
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
