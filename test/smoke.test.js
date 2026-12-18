import { parseCsv } from "../dist/csv.js";
import { num, pdfText, PdfWriter } from "../dist/pdf.js";
import { deflateRawSync, deflateSync, inflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import { PdfDocument, PdfClassicReader, parsePdfToUnicodeCMap, buildSrgbProfile, FontCatalog, IccProfile, ColorTransform, convertDocx, appendDocx, readDocx, renderDocx, spotColor, deviceNColor } from "../dist/index.js";
import { Clut } from "../dist/icc-profile.js";
function setIccD50Header(profile) {
 // Shared synthetic ICC fixture header: keep dateTimeNumber valid now that
 // the production parser verifies the complete ICC calendar field.
 [2024,1,1,0,0,0].forEach((value,index)=>profile.writeUInt16BE(value,24+index*2));
 [0.9642,1,0.8249].forEach((value,index)=>profile.writeInt32BE(Math.round(value*65536),68+index*4));
}
function setIccMediaWhitePoint(profile, xyz) {
 const copy=Buffer.from(profile), count=copy.readUInt32BE(128);
 for(let index=0;index<count;index++){
  const record=132+index*12;
  if(copy.toString("latin1",record,record+4)!=="wtpt") continue;
  const offset=copy.readUInt32BE(record+4);
  copy.write("XYZ ",offset,"latin1");copy.writeUInt32BE(0,offset+4);
  xyz.forEach((value,channel)=>copy.writeInt32BE(Math.round(value*65536),offset+8+channel*4));
  return copy;
 }
 throw new Error("fixture ICC sin tag wtpt");
}
function buildLinearRedOutputProfile() {
 const profile=Buffer.from(buildSrgbProfile());
 const count=profile.readUInt32BE(128);
 for(let index=0;index<count;index++){
  const record=132+index*12;
  if(profile.toString("latin1",record,record+4)!=="rTRC") continue;
  const offset=profile.readUInt32BE(record+4);
  assert.equal(profile.toString("latin1",offset,offset+4),"curv");
  const samples=profile.readUInt32BE(offset+8);
  assert.ok(samples>1);
  for(let sample=0;sample<samples;sample++){
   profile.writeUInt16BE(Math.round(sample*65535/(samples-1)),offset+12+sample*2);
  }
  return profile;
 }
 throw new Error("fixture sRGB sin etiqueta rTRC");
}
import { ZipReader } from "../dist/zip.js";
import { decodePng, pngInfo } from "../dist/png.js";
import { decodeGif, isGif } from "../dist/gif.js";
import { decodeBmp, isBmp } from "../dist/bmp.js";
import { jpegInfo, decodeJpeg, validateJpegEnd } from "../dist/jpeg.js";
import { prepareLayout } from "../dist/textlayout.js";
import { TtfFont } from "../dist/ttf.js";
import { parseXml, textOf } from "../dist/xml.js";
import { resolveBidi } from "../dist/bidi.js";
const require = createRequire(import.meta.url);


function buildSimplePdf(objects) {
 let source="%PDF-1.7\n";
 const offsets=[0];
 for(let index=0;index<objects.length;index++){
  offsets.push(Buffer.byteLength(source,"latin1"));
  source+=(index+1)+" 0 obj\n"+objects[index]+"\nendobj\n";
 }
 const xrefOffset=Buffer.byteLength(source,"latin1");
 source+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n";
 for(let index=1;index<offsets.length;index++){
  source+=String(offsets[index]).padStart(10,"0")+" 00000 n \n";
 }
 source+="trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xrefOffset+"\n%%EOF\n";
 return Buffer.from(source,"latin1");
}
test("PDF /ToUnicode: limita los rangos codespace y mantiene decodificación por longitud más larga",()=>{
 const source=[
  "2 begincodespacerange <00> <7F> <8000> <80FF> endcodespacerange",
  "1 beginbfchar <41> <0041> endbfchar"
 ].join("\n");
 assert.throws(()=>parsePdfToUnicodeCMap(source,{maxEntries:1}),/rangos codespace/);
 const cmap=parsePdfToUnicodeCMap(source);
 assert.equal(cmap.decode(Buffer.from([0x41,0x80,0x01])),"A\uFFFD");
});
test("PDF /ToUnicode: rechaza contadores de bloque que no coinciden con las entradas",()=>{
 const cases=[
  "2 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <01> <0041> endbfchar",
  "1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfchar <01> <0041> endbfchar",
  "1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfrange <01> <02> <0041> endbfrange",
  "begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <01> <0041> endbfchar"
 ];
 for(const source of cases) assert.throws(()=>parsePdfToUnicodeCMap(source),/contador/);
});
test("PDF /ToUnicode: acepta varios bloques con contadores exactos",()=>{
 const cmap=parsePdfToUnicodeCMap([
  "1 begincodespacerange <00> <FF> endcodespacerange",
  "1 beginbfchar <01> <0041> endbfchar",
  "1 beginbfchar <02> <03A9> endbfchar",
  "1 beginbfrange <10> <11> <0061> endbfrange"
 ].join("\n"));
 assert.equal(cmap.decode(Buffer.from([1,2,16,17])),"AΩab");
});
test("PDF /ToUnicode: hereda codespaces y asignaciones del CMap base y permite overrides",()=>{
 const base=parsePdfToUnicodeCMap([
  "1 begincodespacerange <00> <FF> endcodespacerange",
  "2 beginbfchar <01> <0041> <02> <0042> endbfchar"
 ].join("\n"));
 const child=parsePdfToUnicodeCMap("/Base usecmap\n1 beginbfchar <02> <03A9> endbfchar",{baseCMap:base});
 assert.equal(child.decode(Buffer.from([1,2])),"AΩ");
 assert.throws(()=>parsePdfToUnicodeCMap("/Base usecmap\n1 beginbfchar <03> <0043> endbfchar"),/CMap base resuelto/);
});
test("PDF /ToUnicode: CMap sustituye códigos válidos sin asignación con U+FFFD real",()=>{
 const cmap=parsePdfToUnicodeCMap("1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 beginbfchar <0001> <0041> endbfchar");
 assert.equal(cmap.decode(Buffer.from([0,1,0,2])),"A\uFFFD");
});
test("PDF reader: decodifica fuentes simples WinAnsi y aplica /Encoding /Differences",()=>{
 const makePdf=(encoding,content,subtype="/Type1")=>buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  "<< /Type /Font /Subtype "+subtype+" /BaseFont /Helvetica /Encoding "+encoding+" >>",
  "<< /Length "+Buffer.byteLength(content,"latin1")+" >>\nstream\n"+content+"\nendstream"
 ]);
 const winAnsi=new PdfClassicReader(makePdf("/WinAnsiEncoding","BT /F1 12 Tf (caf\\351) Tj ET").toString("latin1"));
 assert.equal(winAnsi.getPageTextRuns(winAnsi.getPages()[0])[0].unicode,"café");
 const differences=new PdfClassicReader(makePdf("<< /BaseEncoding /WinAnsiEncoding /Differences [65 /Euro] >>","BT /F1 12 Tf (A) Tj ET").toString("latin1"));
 assert.equal(differences.getPageTextRuns(differences.getPages()[0])[0].unicode,"€");
 const glyphSequence=new PdfClassicReader(makePdf("<< /BaseEncoding /WinAnsiEncoding /Differences [65 /uniD83DDE00] >>","BT /F1 12 Tf (A) Tj ET").toString("latin1"));
 assert.equal(glyphSequence.getPageTextRuns(glyphSequence.getPages()[0])[0].unicode,"😀");
 const sparseHighDifference=new PdfClassicReader(makePdf("<< /BaseEncoding /WinAnsiEncoding /Differences [200 /Euro] >>","BT /F1 12 Tf (\\310) Tj ET").toString("latin1"));
 assert.equal(sparseHighDifference.getPageTextRuns(sparseHighDifference.getPages()[0])[0].unicode,"€");
 const multiByteDifference=new PdfClassicReader(makePdf("<< /BaseEncoding /WinAnsiEncoding /Differences [65 /uniD83DDE00] >>","BT /F1 12 Tf (AB) Tj ET").toString("latin1"));
 assert.equal(multiByteDifference.getPageTextRuns(multiByteDifference.getPages()[0])[0].unicode,"😀B");
 const glyphScalar=new PdfClassicReader(makePdf("<< /BaseEncoding /WinAnsiEncoding /Differences [65 /u1F600] >>","BT /F1 12 Tf (A) Tj ET").toString("latin1"));
 assert.equal(glyphScalar.getPageTextRuns(glyphScalar.getPages()[0])[0].unicode,"😀");
 const invalidGlyph=new PdfClassicReader(makePdf("<< /BaseEncoding /WinAnsiEncoding /Differences [65 /uniD800] >>","BT /F1 12 Tf (A) Tj ET").toString("latin1"));
 assert.equal(invalidGlyph.getPageTextRuns(invalidGlyph.getPages()[0])[0].unicode,undefined);
 const winAnsiEuro=new PdfClassicReader(makePdf("/WinAnsiEncoding","BT /F1 12 Tf (\\200) Tj ET").toString("latin1"));
 assert.equal(winAnsiEuro.getPageTextRuns(winAnsiEuro.getPages()[0])[0].unicode,"€");
 const winAnsiPunctuation=new PdfClassicReader(makePdf("/WinAnsiEncoding","BT /F1 12 Tf (\\202\\205) Tj ET").toString("latin1"));
 assert.equal(winAnsiPunctuation.getPageTextRuns(winAnsiPunctuation.getPages()[0])[0].unicode,"‚…");
 const standardDifference=new PdfClassicReader(makePdf("<< /BaseEncoding /StandardEncoding /Differences [128 /Euro] >>","BT /F1 12 Tf (\\200) Tj ET").toString("latin1"));
 assert.equal(standardDifference.getPageTextRuns(standardDifference.getPages()[0])[0].unicode,"€");
 const macRoman=new PdfClassicReader(makePdf("/MacRomanEncoding","BT /F1 12 Tf (\\200) Tj ET").toString("latin1"));
 assert.equal(macRoman.getPageTextRuns(macRoman.getPages()[0])[0].unicode,"Ä");
 const standard=new PdfClassicReader(makePdf("/StandardEncoding","BT /F1 12 Tf (A) Tj ET").toString("latin1"));
 assert.equal(standard.getPageTextRuns(standard.getPages()[0])[0].unicode,"A");
 const unsupported=new PdfClassicReader(makePdf("/StandardEncoding","BT /F1 12 Tf (\\200) Tj ET").toString("latin1"));
 assert.equal(unsupported.getPageTextRuns(unsupported.getPages()[0])[0].unicode,undefined);
 const standardQuote=new PdfClassicReader(makePdf("/StandardEncoding","BT /F1 12 Tf (\\047) Tj ET").toString("latin1"));
 assert.equal(standardQuote.getPageTextRuns(standardQuote.getPages()[0])[0].unicode,"’");
 const standardExtended=new PdfClassicReader(makePdf("/StandardEncoding","BT /F1 12 Tf (\\241) Tj ET").toString("latin1"));
 assert.equal(standardExtended.getPageTextRuns(standardExtended.getPages()[0])[0].unicode,"¡");
 const standardOrdinalFemale=new PdfClassicReader(makePdf("/StandardEncoding","BT /F1 12 Tf (\\320) Tj ET").toString("latin1"));
 assert.equal(standardOrdinalFemale.getPageTextRuns(standardOrdinalFemale.getPages()[0])[0].unicode,"ª");
 const standardOrdinalMale=new PdfClassicReader(makePdf("/StandardEncoding","BT /F1 12 Tf (\\324) Tj ET").toString("latin1"));
 assert.equal(standardOrdinalMale.getPageTextRuns(standardOrdinalMale.getPages()[0])[0].unicode,"º");
 const defaultEncodingPdf=buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  "<< /Length 22 >>\nstream\nBT /F1 12 Tf (A) Tj ET\nendstream"
 ]);
 const defaultEncoding=new PdfClassicReader(defaultEncodingPdf.toString("latin1"));
 assert.equal(defaultEncoding.getPageTextRuns(defaultEncoding.getPages()[0])[0].unicode,"A");
 const unknownDifference=new PdfClassicReader(makePdf("<< /BaseEncoding /WinAnsiEncoding /Differences [65 /UnknownGlyphName] >>","BT /F1 12 Tf (A) Tj ET").toString("latin1"));
 assert.equal(unknownDifference.getPageTextRuns(unknownDifference.getPages()[0])[0].unicode,undefined);
 const composite=new PdfClassicReader(makePdf("/WinAnsiEncoding","BT /F1 12 Tf (A) Tj ET","/Type0").toString("latin1"));
 assert.throws(()=>composite.getPageTextRuns(composite.getPages()[0]),/debe declarar \/DescendantFonts/);
 const cmap="1 begincodespacerange <00> <FF> endcodespacerange\n1 beginbfchar <41> <03A9> endbfchar";
 const priorityPdf=buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /ToUnicode 5 0 R >>",
  "<< /Length "+Buffer.byteLength(cmap,"latin1")+" >>\nstream\n"+cmap+"\nendstream",
  "<< /Length 22 >>\nstream\nBT /F1 12 Tf (A) Tj ET\nendstream"
 ]);
 const priority=new PdfClassicReader(priorityPdf.toString("latin1"));
 assert.equal(priority.getPageTextRuns(priority.getPages()[0])[0].unicode,"Ω");
});
test("PDF reader: getPageTextRuns resuelve /ToUnicode desde el recurso de fuente activo",()=>{
 const cmap="1 begincodespacerange <0000> <FFFF> endcodespacerange\n2 beginbfchar <0001> <0041> <0002> <03A9> endbfchar";
 const content="BT /F1 12 Tf <0001> Tj [<0002> 120 <0001>] TJ ET";
 const cmapEncoded=deflateSync(Buffer.from(cmap,"latin1"));
 const cmapStream="<< /Length "+cmapEncoded.length+" /Filter /FlateDecode >>\nstream\n"+cmapEncoded.toString("latin1")+"\nendstream";
 const contentStream="<< /Length "+Buffer.byteLength(content,"latin1")+" >>\nstream\n"+content+"\nendstream";
 const pdf=buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>",
  "<< /Type /Font /Subtype /Type0 /BaseFont /TestFont /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 5 0 R >>",
  cmapStream,
  contentStream,
  "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /TestFont /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>"
 ]);
 const reader=new PdfClassicReader(pdf.toString("latin1"));
 const runs=reader.getPageTextRuns(reader.getPages()[0]);
 assert.deepEqual(runs.map(run=>run.unicode),["A","Ω","A"]);
 assert.ok(runs.every(run=>run.fontResourceName==="F1"));
 assert.deepEqual(runs.map(run=>[...run.bytes]),[[0,1],[0,2],[0,1]]);
});

test("PDF reader: resuelve /UseCMap indirecto, hereda códigos y aplica overrides locales",()=>{
 const baseCmap="1 begincodespacerange <00> <FF> endcodespacerange\n2 beginbfchar <01> <0041> <02> <0042> endbfchar";
 const childCmap="/Base usecmap\n1 beginbfchar <02> <03A9> endbfchar";
 const content="BT /F1 12 Tf <0102> Tj ET";
 const stream=(body)=>"<< /Length "+Buffer.byteLength(body,"latin1")+" >>\nstream\n"+body+"\nendstream";
 const pdf=buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>",
  "<< /Type /Font /Subtype /Type0 /BaseFont /TestFont /Encoding /Identity-H /DescendantFonts [8 0 R] /ToUnicode 6 0 R >>",
  stream(baseCmap),
  "<< /Length "+Buffer.byteLength(childCmap,"latin1")+" /UseCMap 5 0 R >>\nstream\n"+childCmap+"\nendstream",
  stream(content),
  "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /TestFont /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>"
 ]);
 const reader=new PdfClassicReader(pdf.toString("latin1"));
 const runs=reader.getPageTextRuns(reader.getPages()[0]);
 assert.equal(runs[0].unicode,"AΩ");
});

test("PDF reader: rechaza ciclos y CMaps predefinidos por nombre en /UseCMap",()=>{
 const cmap="1 begincodespacerange <00> <FF> endcodespacerange\n1 beginbfchar <01> <0041> endbfchar";
 const content="BT /F1 12 Tf <01> Tj ET";
 const stream=(dictionary,body)=>"<< /Length "+Buffer.byteLength(body,"latin1")+" "+dictionary+" >>\nstream\n"+body+"\nendstream";
 const makePdf=(toUnicode)=>buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>",
  "<< /Type /Font /Subtype /Type0 /BaseFont /TestFont /Encoding /Identity-H /DescendantFonts [8 0 R] /ToUnicode "+toUnicode+" >>",
  stream("/UseCMap 6 0 R",cmap),
  stream("/UseCMap 5 0 R",cmap),
  stream("",content),
  "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /TestFont /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>"
 ]);
 const cyclic=new PdfClassicReader(makePdf("5 0 R").toString("latin1"));
 assert.throws(()=>cyclic.getPageTextRuns(cyclic.getPages()[0]),/Cadena circular de \/UseCMap/);
 const namedPdf=buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>",
  "<< /Type /Font /Subtype /Type0 /BaseFont /TestFont /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 5 0 R >>",
  stream("/UseCMap /Identity-H",cmap),
  stream("",content),
  "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /TestFont /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>"
 ]);
 const named=new PdfClassicReader(namedPdf.toString("latin1"));
 assert.throws(()=>named.getPageTextRuns(named.getPages()[0]),/predefinidos por nombre aún no están soportados/);
});
function findPdfImageStream(pdf, colorSpaceToken, matchIndex=0) {
 const latin=pdf.toString("latin1"), marker="/Subtype /Image";
 let imageAt=latin.indexOf(marker);
 let matched=0;
 while(imageAt>=0){
  const dictStart=latin.lastIndexOf("<<",imageAt);
  const streamAt=latin.indexOf("stream\n",imageAt);
  const endObjAt=latin.indexOf("endobj",imageAt);
  if(dictStart>=0&&streamAt>=0&&(endObjAt<0||streamAt<endObjAt)){
   const dictionary=latin.slice(dictStart,streamAt);
   if(dictionary.includes(colorSpaceToken)){
    const match=/\/Length\s+(\d+)(?:\s+(\d+)\s+R)?/.exec(dictionary);
    let length=Number(match?.[1]);
    if(match?.[2]){
     const objectLength=new RegExp("(?:^|\\n)"+match[1]+"\\s+"+match[2]+"\\s+obj\\s+(\\d+)\\s+endobj").exec(latin);
     length=Number(objectLength?.[1]);
    }
    if(Number.isSafeInteger(length)&&length>=0){
     const stream=pdf.subarray(streamAt+7,streamAt+7+length);
     if(matched++===matchIndex) return dictionary.includes("/Filter /FlateDecode") ? inflateSync(stream) : stream;
    }
   }
  }
  imageAt=latin.indexOf(marker,imageAt+marker.length);
 }
 throw new Error(`No PDF image XObject found for color space ${colorSpaceToken}`);
}

test("PdfWriter: rechaza cuerpos string que se truncarían al codificar Latin-1", () => {
  const writer = new PdfWriter();
  assert.doesNotThrow(() => writer.add("<< /Type /Catalog >>"));
  assert.doesNotThrow(() => writer.add("<< /Info (café) >>"), "Latin-1 accented text remains representable");
  assert.doesNotThrow(() => writer.add(Buffer.from([0x00, 0xff])));
  for (const value of ["\u0100", "texto \u20ac", "emoji \ud83d\ude00", "\ud800"]) {
    assert.throws(
      () => writer.add(value),
      /solo caracteres Latin-1/,
      "object body strings must not silently lose Unicode code points",
    );
  }
  assert.match(pdfText("texto € 😀"), /^</, "Unicode PDF strings remain supported through pdfText()");
  const longUnicode = "á€😀漢".repeat(8192);
  const serialized = pdfText(longUnicode);
  assert.ok(serialized.startsWith("<feff"), "UTF-16BE output retains its BOM");
  assert.equal(serialized.length, 6 + longUnicode.length * 4, "long Unicode text is encoded without truncation");
  assert.equal(Buffer.from(serialized.slice(1, -1), "hex").readUInt16BE(2), longUnicode.charCodeAt(0));
});

test("PdfWriter: addStream valida el diccionario Latin-1 y el tipo de datos antes de serializar", () => {
  const writer = new PdfWriter();
  const payload = Buffer.from("contenido de prueba", "utf8");
  assert.doesNotThrow(() => writer.addStream("/Type /Metadata", payload, false));
  assert.doesNotThrow(() => writer.addStream("/Type /Metadata", payload));
  // Long valid fragments must be scanned without allocating a per-character array.
  assert.doesNotThrow(() => writer.addStream("/" + "A".repeat(512 * 1024), Buffer.alloc(0), false));
  for (const entries of ["/Type /Metadata €", "/Type /Metadata 😀", "\u0100"]) {
    assert.throws(
      () => writer.addStream(entries, payload),
      /solo caracteres Latin-1/,
      "dictionary fragments must not be silently truncated by Latin-1 encoding",
    );
  }
  assert.throws(() => writer.addStream("/Type /Metadata", "not a buffer"), /deben ser un Buffer/);
  assert.throws(() => writer.addStream("/Type /Metadata", payload, "yes"), /debe ser booleana/);
});

test("Bidi: paired brackets apply N0 context resolution in RTL paragraphs",()=>{
 const oppositeContext=resolveBidi(Array.from("אבA([bc])גד"));
 assert.equal(oppositeContext.paragraphLevel,1);
 for(const index of [3,4,7,8]) assert.equal(oppositeContext.levels[index],2,
  "los pares con texto L y contexto fuerte previo L deben resolverse como L");
 assert.deepEqual(oppositeContext.levels.slice(5,7),[2,2]);

 const embeddingContext=resolveBidi(Array.from("אב([abc])גד"));
 for(const index of [2,3,7,8]) assert.equal(embeddingContext.levels[index],1,
  "si el contexto previo es R, los corchetes conservan la dirección de incrustación");
});
 
test("CSV parser handles quoted delimiters, escaped quotes, multiline cells and BOM",()=>{
 assert.deepEqual(parseCsv('\uFEFFname,description\r\nAlice,"hello, world"\r\nBob,"He said ""yes"""\r\nCara,"line one\nline two"\r\n'),[
  ["name","description"],["Alice","hello, world"],["Bob",'He said "yes"'],["Cara","line one\nline two"]
 ]);
 assert.deepEqual(parseCsv('name;note\r\nA;"x;y"\r\nB;"a\r\nb"\r\n'),[
  ["name","note"],["A","x;y"],["B","a\r\nb"]
 ]);
 assert.deepEqual(parseCsv('a,b\n1,2\n\n'),[["a","b"],["1","2"]]);
});
test("CSV parser rejects malformed quoting with a location",()=>{
 assert.throws(()=>parseCsv('a,b\n1,"broken'),/línea 2, columna 9: campo entrecomillado sin cierre/);
 assert.throws(()=>parseCsv('a,b\n1,ab"cd'),/comilla dentro de un campo no entrecomillado/);
 assert.throws(()=>parseCsv('a,b\n1,"ok"x'),/caracteres después de cerrar/);
});

test("PDF number serialization rejects non-finite and exponent-form values", () => {
 assert.equal(num(12.34567), "12.346");
 assert.equal(num(-0.0001), "0");
 assert.equal(num(-0), "0");
 for (const value of [NaN, Infinity, -Infinity, 1e21, -1e21]) {
  assert.throws(() => num(value), /Número PDF fuera del rango serializable/);
 }
 assert.equal(num(1e20), "100000000000000000000");
});
function buildMft1Tag(inCh,outCh,grid,clutValues){
 const size=48+inCh*256+Math.pow(grid,inCh)*outCh+outCh*256;
 const tag=Buffer.alloc(size);
 tag.write("mft1",0,"latin1");tag[8]=inCh;tag[9]=outCh;tag[10]=grid;
 for(let i=0;i<9;i++) tag.writeInt32BE(i%4===0?65536:0,12+i*4);
 let p=48;
 for(let c=0;c<inCh;c++) for(let i=0;i<256;i++) tag[p++]=i;
 for(const value of clutValues) tag[p++]=value;
 for(let c=0;c<outCh;c++) for(let i=0;i<256;i++) tag[p++]=i;
 return tag;
}
function buildRgbMabProfile(){
 const tag=Buffer.alloc(204);
 tag.write("mAB ",0,"latin1");tag[8]=3;tag[9]=3;
 tag.writeUInt32BE(104,12); // B curves
 tag.writeUInt32BE(68,20);  // M curves
 tag.writeUInt32BE(140,24); // CLUT
 tag.writeUInt32BE(32,28);  // A curves
 const curve=(offset)=>{
  tag.write("curv",offset,"latin1");
  tag.writeUInt32BE(0,offset+4);
  tag.writeUInt32BE(0,offset+8);
 };
 for(const base of [32,68,104]) for(let channel=0;channel<3;channel++) curve(base+channel*12);
 tag[140]=2;tag[141]=2;tag[142]=2;tag[156]=1;
 let p=160;
 for(let r=0;r<2;r++) for(let g=0;g<2;g++) for(let b=0;b<2;b++){
  tag[p++]=r*64;tag[p++]=g*32;tag[p++]=b*96;
 }
 const offset=144,total=offset+tag.length,profile=Buffer.alloc(total);
 profile.writeUInt32BE(total,0);profile[8]=4;
 profile.write("mntr",12,"latin1");profile.write("RGB ",16,"latin1");
 profile.write("XYZ ",20,"latin1");profile.write("acsp",36,"latin1");
 setIccD50Header(profile);
 profile.writeUInt32BE(1,128);profile.write("A2B0",132,"latin1");
 profile.writeUInt32BE(offset,136);profile.writeUInt32BE(tag.length,140);
 tag.copy(profile,offset);
 return profile;
}
function buildLabMabProfile(isBtoA){
 const outCh=isBtoA?4:3;
 const tag=Buffer.alloc(52+8*outCh);
 tag.write(isBtoA?"mBA ":"mAB ",0,"latin1");
 tag[8]=3;tag[9]=outCh;tag.writeUInt32BE(32,24);
 tag[32]=2;tag[33]=2;tag[34]=2;tag[48]=1;
 let p=52;
 for(let l=0;l<2;l++) for(let a=0;a<2;a++) for(let b=0;b<2;b++){
  const values=isBtoA?[a,l,b,0]:[l,a,b];
  for(let channel=0;channel<outCh;channel++) tag[p++]=Math.round(values[channel]*255);
 }
 const offset=144,total=offset+tag.length,profile=Buffer.alloc(total);
 profile.writeUInt32BE(total,0);profile[8]=4;
 profile.write("mntr",12,"latin1");
 profile.write(isBtoA?"CMYK":"RGB ",16,"latin1");
 profile.write("Lab ",20,"latin1");profile.write("acsp",36,"latin1");
 setIccD50Header(profile);
 profile.writeUInt32BE(1,128);
 profile.write(isBtoA?"B2A0":"A2B0",132,"latin1");
 profile.writeUInt32BE(offset,136);profile.writeUInt32BE(tag.length,140);
 tag.copy(profile,offset);
 return profile;
}
function buildGrayOutputMbaProfile(){
 const tag=Buffer.alloc(252);tag.write("mBA ",0,"latin1");tag[8]=3;tag[9]=4;
 tag.writeUInt32BE(32,12);tag.writeUInt32BE(68,16);tag.writeUInt32BE(116,20);tag.writeUInt32BE(152,24);tag.writeUInt32BE(204,28);
 const curve=(offset)=>{tag.write("curv",offset,"latin1");tag.writeUInt32BE(0,offset+4);tag.writeUInt32BE(0,offset+8);};
 for(let i=0;i<3;i++) curve(32+i*12);
 const matrix=[1,0,0,0,1,0,0,0,1,0,0,0];
 for(let i=0;i<12;i++) tag.writeInt32BE(matrix[i]*65536,68+i*4);
 for(let i=0;i<3;i++) curve(116+i*12);
 tag[152]=2;tag[153]=2;tag[154]=2;tag[168]=1;
 for(let i=0;i<8;i++) [26,51,77,102].forEach((value,c)=>{tag[172+i*4+c]=value;});
 for(let i=0;i<4;i++) curve(204+i*12);
 const offset=144,total=offset+tag.length,b=Buffer.alloc(total);
 b.writeUInt32BE(total,0);b[8]=4;b.write("mntr",12,"latin1");b.write("CMYK",16,"latin1");b.write("XYZ ",20,"latin1");b.write("acsp",36,"latin1");setIccD50Header(b);
 b.writeUInt32BE(1,128);b.write("B2A0",132,"latin1");b.writeUInt32BE(offset,136);b.writeUInt32BE(tag.length,140);tag.copy(b,offset);
 return b;
}
function buildSharedCurveMbaProfile(){
 const tag=Buffer.alloc(232);tag.write("mBA ",0,"latin1");tag[8]=3;tag[9]=4;
 tag.writeUInt32BE(32,12);tag.writeUInt32BE(80,16);tag.writeUInt32BE(44,20);
 tag.writeUInt32BE(128,24);tag.writeUInt32BE(180,28);
 const curve=(offset)=>{tag.write("curv",offset,"latin1");tag.writeUInt32BE(0,offset+4);tag.writeUInt32BE(0,offset+8);};
 // B curves at 32,44,56 and M curves at 44,56,68 share two elements.
 for(const offset of [32,44,56,68]) curve(offset);
 const matrix=[1,0,0,0,1,0,0,0,1,0,0,0];
 for(let i=0;i<12;i++) tag.writeInt32BE(matrix[i]*65536,80+i*4);
 tag[128]=2;tag[129]=2;tag[130]=2;tag[144]=1;
 for(let i=0;i<8;i++) [26,51,77,102].forEach((value,c)=>{tag[148+i*4+c]=value;});
 for(let i=0;i<4;i++) curve(180+i*12);
 const offset=144,total=offset+tag.length,b=Buffer.alloc(total);
 b.writeUInt32BE(total,0);b[8]=4;b.write("mntr",12,"latin1");b.write("CMYK",16,"latin1");b.write("XYZ ",20,"latin1");b.write("acsp",36,"latin1");setIccD50Header(b);
 b.writeUInt32BE(1,128);b.write("B2A0",132,"latin1");b.writeUInt32BE(offset,136);b.writeUInt32BE(tag.length,140);tag.copy(b,offset);
 return b;
}
function buildMft2Tag(inCh,outCh,grid,clutValues,matrix=[1,0,0,0,1,0,0,0,1]){
 const size=52+inCh*4+Math.pow(grid,inCh)*outCh*2+outCh*4;
 const tag=Buffer.alloc(size);
 tag.write("mft2",0,"latin1");tag[8]=inCh;tag[9]=outCh;tag[10]=grid;
 for(let i=0;i<9;i++) tag.writeInt32BE(Math.round(matrix[i]*65536),12+i*4);
 let p=48;tag.writeUInt16BE(2,p);tag.writeUInt16BE(2,p+2);p+=4;
 for(let c=0;c<inCh;c++){tag.writeUInt16BE(0,p);tag.writeUInt16BE(65535,p+2);p+=4;}
 for(const value of clutValues){tag.writeUInt16BE(Math.round(value*65535),p);p+=2;}
 for(let c=0;c<outCh;c++){tag.writeUInt16BE(0,p);tag.writeUInt16BE(65535,p+2);p+=4;}
 return tag;
}
function buildGrayXyzMft2Profile(){
 const matrix=[0,1,0,0,0,1,1,0,0];
 const clutValues=[];
 for(let i=0;i<8;i++) clutValues.push((i>>2)&1);
 const tag=buildMft2Tag(3,1,2,clutValues,matrix);
 const offset=144,total=offset+tag.length,b=Buffer.alloc(total);
 b.writeUInt32BE(total,0);b[8]=4;b.write("mntr",12,"latin1");b.write("GRAY",16,"latin1");b.write("XYZ ",20,"latin1");b.write("acsp",36,"latin1");setIccD50Header(b);
 b.writeUInt32BE(1,128);b.write("B2A0",132,"latin1");b.writeUInt32BE(offset,136);b.writeUInt32BE(tag.length,140);tag.copy(b,offset);
 return b;
}
function buildGrayMft2HighResolutionProfile(grid=64){
 const values=[];
 for(let i=0;i<grid;i++){
  values.push(i/(grid-1),0.5,0.5);
 }
 const a2b=buildMft2Tag(1,3,grid,values);
 const offset=156,total=offset+a2b.length,b=Buffer.alloc(total);
 b.writeUInt32BE(total,0);b[8]=4;b.write("mntr",12,"latin1");
 b.write("GRAY",16,"latin1");b.write("Lab ",20,"latin1");b.write("acsp",36,"latin1");
 setIccD50Header(b);
 b.writeUInt32BE(1,128);b.write("A2B0",132,"latin1");
 b.writeUInt32BE(offset,136);b.writeUInt32BE(a2b.length,140);a2b.copy(b,offset);
 return b;
}
function buildGrayLutProfile(){
 const a2b=buildMft1Tag(1,3,2,[0,128,128,255,128,128]);
 const b2bValues=[];
 for(let i=0;i<8;i++) b2bValues.push((i>>2)&1?255:0);
 const b2a=buildMft1Tag(3,1,2,b2bValues);
 const aOffset=156,bOffset=(aOffset+a2b.length+3)&~3,total=bOffset+b2a.length;
 const b=Buffer.alloc(total);b.writeUInt32BE(total,0);b[8]=4;
 b.write("mntr",12,"latin1");b.write("GRAY",16,"latin1");b.write("Lab ",20,"latin1");b.write("acsp",36,"latin1");setIccD50Header(b);
 b.writeUInt32BE(2,128);
 b.write("A2B0",132,"latin1");b.writeUInt32BE(aOffset,136);b.writeUInt32BE(a2b.length,140);
 b.write("B2A0",144,"latin1");b.writeUInt32BE(bOffset,148);b.writeUInt32BE(b2a.length,152);
 a2b.copy(b,aOffset);b2a.copy(b,bOffset);
 return b;
}
function buildGrayProfile(whitePoint=[0.9642,1,0.8249]){
 const b=Buffer.alloc(192);
 b.writeUInt32BE(192,0);
 b[8]=4;
 b.write("mntr",12,"latin1");
 b.write("GRAY",16,"latin1");
 b.write("XYZ ",20,"latin1");
 b.write("acsp",36,"latin1");setIccD50Header(b);
 b.writeUInt32BE(2,128);
 b.write("kTRC",132,"latin1");
 b.writeUInt32BE(156,136);
 b.writeUInt32BE(14,140);
 b.write("wtpt",144,"latin1");
 b.writeUInt32BE(172,148);
 b.writeUInt32BE(20,152);
 b.write("curv",156,"latin1");
 b.writeUInt32BE(0,160);
 b.writeUInt32BE(1,164);
 b.writeUInt16BE(256,168);
 b.write("XYZ ",172,"latin1");
 for(let i=0;i<3;i++) b.writeInt32BE(Math.round(whitePoint[i]*65536),180+i*4);
 return b;
}
function crc32(data){let c=0xffffffff;for(const b of data){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^(c&1?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function zipDeflated(name,text,withDescriptor=false,descriptorSignature=true,dataOverride=null,trailingCompressed=Buffer.alloc(0)){
 const n=Buffer.from(name),d=dataOverride??Buffer.from(text),compressed=Buffer.concat([deflateRawSync(d),trailingCompressed]),crc=crc32(d),flags=withDescriptor?8:0;
 const l=Buffer.alloc(30+n.length);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(flags,6);l.writeUInt16LE(8,8);
 if(!withDescriptor){l.writeUInt32LE(crc,14);l.writeUInt32LE(compressed.length,18);l.writeUInt32LE(d.length,22);}
 l.writeUInt16LE(n.length,26);n.copy(l,30);
 const descriptor=withDescriptor?(()=>{const offset=descriptorSignature?4:0,b=Buffer.alloc(offset+12);if(descriptorSignature)b.writeUInt32LE(0x08074b50);b.writeUInt32LE(crc,offset);b.writeUInt32LE(compressed.length,offset+4);b.writeUInt32LE(d.length,offset+8);return b;})():Buffer.alloc(0);
 const local=Buffer.concat([l,compressed,descriptor]),c=Buffer.alloc(46+n.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(8,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(compressed.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);n.copy(c,46);
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(local.length,16);
 return Buffer.concat([local,c,e]);
}
function zipPackage(entries){
 const locals=[],centrals=[];let offset=0;
 for(const [name,text] of entries){
  const n=Buffer.from(name),d=Buffer.isBuffer(text)?text:Buffer.from(text),crc=crc32(d);
  const l=Buffer.alloc(30+n.length+d.length);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(d.length,18);l.writeUInt32LE(d.length,22);l.writeUInt16LE(n.length,26);n.copy(l,30);d.copy(l,30+n.length);locals.push(l);
  const c=Buffer.alloc(46+n.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);n.copy(c,46);centrals.push(c);offset+=l.length;
 }
 const central=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,central,end]);
}
function zip(name,text,bad=false,comment=Buffer.alloc(0),extra=Buffer.alloc(0)){const n=Buffer.from(name),d=Buffer.from(text),crc=(crc32(d)+(bad?1:0))>>>0,l=Buffer.alloc(30+n.length+extra.length+d.length);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(d.length,18);l.writeUInt32LE(d.length,22);l.writeUInt16LE(n.length,26);l.writeUInt16LE(extra.length,28);n.copy(l,30);extra.copy(l,30+n.length);d.copy(l,30+n.length+extra.length);const c=Buffer.alloc(46+n.length+extra.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt16LE(extra.length,30);n.copy(c,46);extra.copy(c,46+n.length);const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(l.length,16);e.writeUInt16LE(comment.length,20);return Buffer.concat([l,c,e,comment]);}
function pngChunk(type, body=Buffer.alloc(0)) {
 const name=Buffer.from(type), crcInput=Buffer.concat([name,body]), out=Buffer.alloc(12+body.length);
 out.writeUInt32BE(body.length,0);name.copy(out,4);body.copy(out,8);out.writeUInt32BE(crc32(crcInput),8+body.length);return out;
}
function tinyPng({width=1,height=1,depth=8,colorType=2,raw=Buffer.from([0,255,0,0]),badCrc=false,icc}={}) {
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=depth;ihdr[9]=colorType;
 const header=pngChunk("IHDR",ihdr), compressed=pngChunk("IDAT",require("node:zlib").deflateSync(raw)), end=pngChunk("IEND");
 const iccp=icc?pngChunk("iCCP",Buffer.concat([Buffer.from("Test profile\0\0","latin1"),require("node:zlib").deflateSync(icc)])):null;
 if(badCrc) header[header.length-1]^=1;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),header,...(iccp?[iccp]:[]),compressed,end]);
}
function tinyGif() {
 const header=Buffer.from("GIF89a","ascii"), screen=Buffer.alloc(7);screen.writeUInt16LE(1,0);screen.writeUInt16LE(1,2);screen[4]=0x80;
 const palette=Buffer.from([255,0,0,0,255,0]), descriptor=Buffer.alloc(10);descriptor[0]=0x2c;descriptor.writeUInt16LE(1,5);descriptor.writeUInt16LE(1,7);
 return Buffer.concat([header,screen,palette,descriptor,Buffer.from([2,2,0x44,0x01,0,0x3b])]);
}
function tinyBmp() {
 const b=Buffer.alloc(58);b.write("BM",0,"ascii");b.writeUInt32LE(58,2);b.writeUInt32LE(54,10);b.writeUInt32LE(40,14);
 b.writeInt32LE(1,18);b.writeInt32LE(1,22);b.writeUInt16LE(1,26);b.writeUInt16LE(24,28);b.writeUInt32LE(0,30);b.writeUInt32LE(4,34);
 b[54]=0;b[55]=0;b[56]=255;return b;
}
function tinyBmpV5(icc,{colorSpace=0x4d424544,profileData=128,profileSize=icc.length,declaredSize,intent=0}={}) {
 const pixelOffset=138,profileStart=14+profileData;
 const length=Math.max(14+128+icc.length,profileStart+profileSize);
 const b=Buffer.alloc(length);b.write("BM",0,"ascii");b.writeUInt32LE(declaredSize??length,2);b.writeUInt32LE(pixelOffset,10);b.writeUInt32LE(124,14);
 b.writeInt32LE(1,18);b.writeInt32LE(1,22);b.writeUInt16LE(1,26);b.writeUInt16LE(24,28);b.writeUInt32LE(0,30);b.writeUInt32LE(4,34);
 b.writeUInt32LE(colorSpace,70);b.writeUInt32LE(intent,122);b.writeUInt32LE(profileData,126);b.writeUInt32LE(profileSize,130);
 b[138]=0;b[139]=0;b[140]=255;
 if(profileStart>=0&&profileStart+icc.length<=b.length)icc.copy(b,profileStart);
 return b;
}
function tinyBmp32(alphaByte=0) {
 const b=Buffer.alloc(58);b.write("BM",0,"ascii");b.writeUInt32LE(58,2);b.writeUInt32LE(54,10);b.writeUInt32LE(40,14);
 b.writeInt32LE(1,18);b.writeInt32LE(1,22);b.writeUInt16LE(1,26);b.writeUInt16LE(32,28);b.writeUInt32LE(0,30);b.writeUInt32LE(4,34);
 b[54]=0;b[55]=0;b[56]=255;b[57]=alphaByte;return b;
}
function tinyBmp32Bitfields(alpha=128) {
 const b=Buffer.alloc(74);b.write("BM",0,"ascii");b.writeUInt32LE(74,2);b.writeUInt32LE(70,10);b.writeUInt32LE(56,14);
 b.writeInt32LE(1,18);b.writeInt32LE(1,22);b.writeUInt16LE(1,26);b.writeUInt16LE(32,28);b.writeUInt32LE(3,30);b.writeUInt32LE(4,34);
 b.writeUInt32LE(0x00ff0000,54);b.writeUInt32LE(0x0000ff00,58);b.writeUInt32LE(0x000000ff,62);b.writeUInt32LE(0xff000000,66);
 b[70]=0;b[71]=0;b[72]=255;b[73]=alpha;return b;
}

function tinyJpegHeader(width=1,height=1) {
 const sof=Buffer.from([0xff,0xc0,0,11,8,(height>>8)&255,height&255,(width>>8)&255,width&255,1,1,0x11,0]);
 const sos=Buffer.from([0xff,0xda,0,8,1,1,0,0,63,0]);
 return Buffer.concat([Buffer.from([0xff,0xd8]),sof,sos]);
}
function jpegWithDht(counts,symbols,selector=0) {
 const payload=Buffer.from([selector,...counts,...symbols]),marker=Buffer.alloc(4+payload.length);
 marker.set([0xff,0xc4]);marker.writeUInt16BE(payload.length+2,2);payload.copy(marker,4);
 return Buffer.concat([Buffer.from([0xff,0xd8]),marker,tinyJpegHeader().subarray(2)]);
}
function jpegSegment(marker,payload) {
 const out=Buffer.alloc(4+payload.length);out[0]=0xff;out[1]=marker;out.writeUInt16BE(payload.length+2,2);payload.copy(out,4);return out;
}
function insertJpegSegmentBeforeSos(jpeg,marker,payload) {
 const sos=jpeg.indexOf(Buffer.from([0xff,0xda]));
 if(sos<0)throw new Error("Fixture JPEG sin SOS");
 return Buffer.concat([jpeg.subarray(0,sos),jpegSegment(marker,payload),jpeg.subarray(sos)]);
}
function jpegWithSegmentBeforeSos(marker,payload) {
 return insertJpegSegmentBeforeSos(tinyJpegHeader(),marker,payload);
}
function tinyDecodableJpeg(entropy=Buffer.from([0x3f,0xff,0xd9])) {
 const quant=Buffer.from([0,...Array(64).fill(1)]);
 const counts=[1,...Array(15).fill(0)];
 const huffman=Buffer.from([0,...counts,0,0x10,...counts,0]);
 let jpeg=jpegWithSegmentBeforeSos(0xdb,quant);
 jpeg=insertJpegSegmentBeforeSos(jpeg,0xc4,huffman);
 return Buffer.concat([jpeg,entropy]);
}
function tinyRgbDecodableJpeg() {
 const sofPayload=Buffer.from([8,0,1,0,1,3,1,0x11,0,2,0x11,0,3,0x11,0]);
 const sosPayload=Buffer.from([3,1,0,2,0,3,0,0,63,0]);
 const quant=Buffer.from([0,...Array(64).fill(1)]);
 const counts=[1,...Array(15).fill(0)];
 const huffman=Buffer.from([0,...counts,0,0x10,...counts,0]);
 const adobe=Buffer.from([0x41,0x64,0x6f,0x62,0x65,0,100,0,0,0,0,0]);
 return Buffer.concat([
  Buffer.from([0xff,0xd8]),
  jpegSegment(0xee,adobe),
  jpegSegment(0xc0,sofPayload),
  jpegSegment(0xdb,quant),
  jpegSegment(0xc4,huffman),
  jpegSegment(0xda,sosPayload),
  Buffer.from([0x03,0xff,0xd9]),
 ]);
}
function tinyAdobeYcckJpeg() {
 const sofPayload=Buffer.from([8,0,1,0,1,4,1,0x11,0,2,0x11,0,3,0x11,0,4,0x11,0]);
 const sosPayload=Buffer.from([4,1,0,2,0,3,0,4,0,0,63,0]);
 const quant=Buffer.from([0,...Array(64).fill(1)]);
 const counts=[1,...Array(15).fill(0)];
 const huffman=Buffer.from([0,...counts,0,0x10,...counts,0]);
 const adobe=Buffer.from([0x41,0x64,0x6f,0x62,0x65,0,100,0,0,0,0,2]);
 return Buffer.concat([
  Buffer.from([0xff,0xd8]),
  jpegSegment(0xee,adobe),
  jpegSegment(0xc0,sofPayload),
  jpegSegment(0xdb,quant),
  jpegSegment(0xc4,huffman),
  jpegSegment(0xda,sosPayload),
  Buffer.from([0x00,0xff,0xd9]),
 ]);
}

test("JPEG: rechaza transformaciones Adobe APP14 incompatibles con los componentes",()=>{
 const adobe=(components,transform)=>{
  const marker=Buffer.from([0xff,0xee,0,14,0x41,0x64,0x6f,0x62,0x65,0,100,0,0,0,0,transform]);
  const sof=Buffer.alloc(2+8+3*components);
  sof.set([0xff,0xc0]);sof.writeUInt16BE(8+3*components,2);
  sof[4]=8;sof.writeUInt16BE(1,5);sof.writeUInt16BE(1,7);sof[9]=components;
  for(let i=0;i<components;i++){const p=10+i*3;sof[p]=i+1;sof[p+1]=0x11;sof[p+2]=0;}
  const sos=Buffer.from([0xff,0xda,0,6+2*components,components,...Array.from({length:components},(_,i)=>[i+1,0]).flat(),0,63,0]);
  return Buffer.concat([Buffer.from([0xff,0xd8]),marker,sof,sos]);
 };
 assert.throws(()=>jpegInfo(adobe(3,2)),/APP14 incompatible/);
 assert.throws(()=>jpegInfo(adobe(4,1)),/APP14 incompatible/);
 assert.throws(()=>jpegInfo(adobe(3,3)),/APP14 no válida/);
 assert.doesNotThrow(()=>jpegInfo(adobe(3,1)));
 assert.doesNotThrow(()=>jpegInfo(adobe(4,2)));
 const markerAfterSof=adobe(3,2);
 const app14=markerAfterSof.subarray(2,18), sof=markerAfterSof.subarray(18,37);
 const sos=markerAfterSof.subarray(37);
 const reordered=Buffer.concat([markerAfterSof.subarray(0,2),sof,app14,sos]);
 assert.throws(()=>jpegInfo(reordered),/APP14 incompatible/,"APP14 validation must not depend on marker order");
 assert.throws(
  ()=>jpegInfo(Buffer.concat([markerAfterSof.subarray(0,2),app14,app14,sof,sos])),
  /APP14 duplicado/,
  "conflicting or repeated Adobe APP14 metadata must not silently override the color transform",
 );
 const truncatedApp14=Buffer.from(app14.subarray(0,15));
 truncatedApp14.writeUInt16BE(13,2);
 assert.throws(
  ()=>jpegInfo(Buffer.concat([markerAfterSof.subarray(0,2),truncatedApp14,sof,sos])),
  /longitud del segmento Adobe APP14/,
  "an Adobe APP14 marker without its complete transform byte must be rejected",
 );
});
test("JPEG/ICC/PDF: grayscale with embedded Gray ICC is converted to three-channel RGB",()=>{
 const profile=buildGrayLutProfile();
 const payload=Buffer.concat([
  Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,1]),profile,
 ]);
 const jpeg=insertJpegSegmentBeforeSos(tinyDecodableJpeg(),0xe2,payload);
 const info=jpegInfo(jpeg);
 assert.deepEqual(info.icc,profile);
 const decoded=decodeJpeg(jpeg);
 assert.equal(decoded.components,1);
 const doc=new PdfDocument({profile:"pdf",compress:false});
 doc.image(jpeg,{width:72,height:72});
 const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
 assert.equal(report.images[0].colorSpace,"RGB");
 assert.equal(report.images[0].converted,true);
 const samples=findPdfImageStream(pdf,"/ColorSpace /DeviceRGB");
 assert.equal(samples.length,decoded.data.length*3,
  "Gray ICC conversion must emit three RGB samples per source pixel");
 assert.ok(!latin.includes("/ColorSpace /DeviceGray"),
  "a transformed Gray JPEG must not retain a one-channel DeviceGray declaration");
});

test("JPEG/PDF: grayscale sin ICC conserva DeviceGray y un solo canal",()=>{
 const jpeg=tinyDecodableJpeg();
 const decoded=decodeJpeg(jpeg);
 assert.equal(decoded.components,1);
 assert.equal(decoded.data.length,1);
 const doc=new PdfDocument({profile:"pdf",compress:false});
 doc.image(jpeg,{x:0,y:0,width:72,height:72});
 const pdf=doc.toBuffer(),latin=pdf.toString("latin1");
 const imageAt=latin.indexOf("/Subtype /Image");
 assert.notEqual(imageAt,-1);
 const dictStart=latin.lastIndexOf("<<",imageAt);
 const streamAt=latin.indexOf("stream\n",imageAt);
 const dictionary=latin.slice(dictStart,streamAt);
 assert.match(dictionary,/\/ColorSpace \/DeviceGray/);
 assert.doesNotMatch(dictionary,/\/ColorSpace \/DeviceRGB/);
 assert.deepEqual(findPdfImageStream(pdf,"/ColorSpace /DeviceGray"),jpeg,
  "an untagged grayscale JPEG must retain its original DCT stream rather than being relabeled as RGB");
});

test("JPEG: exige EOI real y permite stuffing, restart markers y scans progresivos",()=>{
 const header=tinyJpegHeader();
 assert.throws(()=>validateJpegEnd(header),/sin marcador EOI/,
  "un JPEG sin datos de imagen ni EOI no debe llegar a un XObject DCTDecode");
 const valid=Buffer.concat([header,Buffer.from([0x21,0xff,0x00,0x22,0xff,0xd0,0x23,0xff,0xd9])]);
 assert.doesNotThrow(()=>validateJpegEnd(valid),
  "FF00 y los marcadores RSTn deben conservarse como datos válidos del scan");
 const secondSos=header.subarray(header.indexOf(Buffer.from([0xff,0xda])));
 const progressive=Buffer.concat([
  header,Buffer.from([0x11]),
  jpegSegment(0xc4,Buffer.from([0,1,...Array(15).fill(0),0])),
  secondSos,Buffer.from([0x12,0xff,0xd9]),
 ]);
 // El DHT y el SOS del segundo scan aparecen después de los primeros datos;
 // el validador debe saltar segmentos intermedios sin confundirlos con EOI.
 assert.doesNotThrow(()=>validateJpegEnd(progressive));
 const payloadWithEoiBytes=Buffer.from([0xff,0xe1,0,6,0x45,0xff,0xd9,0x58]);
 const safeHeader=Buffer.concat([Buffer.from([0xff,0xd8]),payloadWithEoiBytes,header.subarray(2)]);
 assert.doesNotThrow(()=>validateJpegEnd(Buffer.concat([safeHeader,Buffer.from([0x10,0xff,0xd9])])),
  "una secuencia FF D9 dentro de APP payload no debe confundirse con EOI");
 assert.throws(()=>validateJpegEnd(Buffer.concat([header,Buffer.from([0x10,0xff])])),/sin marcador EOI/);
 assert.throws(()=>validateJpegEnd(Buffer.concat([valid,Buffer.from([0x00])])),/datos posteriores al marcador EOI/,
  "el EOI debe terminar el flujo; no se deben incrustar bytes residuales como parte de un JPEG válido");
 assert.throws(()=>validateJpegEnd(Buffer.concat([valid,Buffer.from([0xff,0xd9])])),/datos posteriores al marcador EOI/,
  "un segundo marcador EOI después del final tampoco debe aceptarse");
});
test("JPEG: rechaza bytes ajenos entre segmentos de cabecera",()=>{
 const header=tinyJpegHeader();
 const sosAt=header.indexOf(Buffer.from([0xff,0xda]));
 assert.ok(sosAt>2,"fixture must contain marker segments before SOS");
 const betweenSegments=Buffer.concat([header.subarray(0,sosAt),Buffer.from([0x41]),header.subarray(sosAt)]);
 assert.throws(()=>jpegInfo(betweenSegments),/byte fuera de un segmento antes del scan/,
  "jpegInfo must not silently skip arbitrary bytes between marker segments");
 assert.throws(()=>validateJpegEnd(betweenSegments),/byte fuera de un segmento antes del scan/,
  "the DCT embedding validator must enforce marker framing before SOS");
 const afterSoi=Buffer.concat([header.subarray(0,2),Buffer.from([0x41]),header.subarray(2)]);
 assert.throws(()=>jpegInfo(afterSoi),/byte fuera de un segmento antes del scan/);
 assert.throws(()=>validateJpegEnd(afterSoi),/byte fuera de un segmento antes del scan/);
});
test("PDF: rechaza JPEG truncado antes de incrustarlo como DCTDecode",()=>{
 const doc=new PdfDocument({profile:"pdf",compress:false});
 assert.throws(()=>doc.image(tinyJpegHeader(),{width:72,height:72}),/sin marcador EOI/);
});
test("JPEG: valida identificador y longitud del segmento JFIF APP0",()=>{
 const jfif=Buffer.from([0x4a,0x46,0x49,0x46,0,1,2,1,0,72,0,72,0,0]);
 assert.doesNotThrow(()=>jpegInfo(jpegWithSegmentBeforeSos(0xe0,jfif)));
 assert.throws(
  ()=>jpegInfo(jpegWithSegmentBeforeSos(0xe0,jfif.subarray(0,4))),
  /JFIF/,
  "un identificador JFIF sin NUL ni campos fijos debe rechazarse"
 );
 const missingNul=Buffer.from(jfif);missingNul[4]=0x58;
 assert.throws(
  ()=>jpegInfo(jpegWithSegmentBeforeSos(0xe0,missingNul)),
  /JFIF/,
  "JFIF requiere el terminador NUL del identificador"
 );
 assert.throws(
  ()=>jpegInfo(jpegWithSegmentBeforeSos(0xe0,Buffer.concat([jfif,Buffer.from([0])]))),
  /longitud del segmento JFIF/,
  "el APP0 JFIF no debe contener bytes sobrantes fuera de su miniatura declarada"
 );
 const thumbnail=Buffer.from(jfif);thumbnail[12]=1;thumbnail[13]=1;
 assert.doesNotThrow(
  ()=>jpegInfo(jpegWithSegmentBeforeSos(0xe0,Buffer.concat([thumbnail,Buffer.from([0x11,0x22,0x33])]))),
  "un APP0 JFIF con miniatura RGB completa debe seguir siendo válido"
 );
 assert.throws(
  ()=>jpegInfo(jpegWithSegmentBeforeSos(0xe0,Buffer.concat([thumbnail,Buffer.from([0x11,0x22])]))),
  /longitud del segmento JFIF/,
  "una miniatura RGB incompleta debe rechazarse"
 );
 const invalidUnit=Buffer.from(jfif);invalidUnit[7]=3;
 assert.throws(
  ()=>jpegInfo(jpegWithSegmentBeforeSos(0xe0,invalidUnit)),
  /unidad de densidad JFIF/,
  "JFIF solo define unidades 0, 1 y 2"
 );
});
test("JPEG: rechaza firmas Adobe APP14 truncadas antes del campo de transformación",()=>{
 const signature=Buffer.from("Adobe","latin1");
 for(let length=1;length<signature.length;length++){
  const partial=signature.subarray(0,length);
  assert.throws(
   ()=>jpegInfo(jpegWithSegmentBeforeSos(0xee,partial)),
   /Adobe APP14/,
   "un prefijo parcial de Adobe APP14 no debe pasar como un segmento APP14 ajeno"
  );
 }
 const missingTransform=Buffer.concat([signature,Buffer.from([0,100,0,0,0,0])]);
 assert.throws(
  ()=>jpegInfo(jpegWithSegmentBeforeSos(0xee,missingTransform)),
  /Adobe APP14/,
  "un APP14 que anuncia Adobe pero omite el byte de transformación debe rechazarse"
 );
});
test("JPEG: rechaza marcadores exclusivos de scans fuera de SOS",()=>{
 const base=tinyJpegHeader();
 const inject=marker=>Buffer.concat([base.subarray(0,2),Buffer.from([0xff,marker]),base.subarray(2)]);
 assert.throws(()=>jpegInfo(inject(0xd8)),/SOI duplicado/,
  "a second SOI marker must not be silently ignored in the header");
 assert.throws(()=>jpegInfo(inject(0x00)),/FF00 fuera de un scan/,
  "byte stuffing is only meaningful inside entropy-coded scan data");
 for(const marker of [0xd0,0xd1,0xd2,0xd3,0xd4,0xd5,0xd6,0xd7]){
  assert.throws(()=>jpegInfo(inject(marker)),/reinicio fuera de un scan/,
   "restart markers cannot occur in the pre-SOS marker stream");
 }
 assert.doesNotThrow(()=>jpegInfo(base),"the valid minimal JPEG header remains accepted");
});
test("JPEG: valida componentes y parámetros espectrales de SOS antes de incrustar",()=>{
 const make=(ids,scanIds=ids,progressive=false,spectral=[0,63,0],selectors=scanIds.map(()=>0))=>{
  const sofPayload=Buffer.from([8,0,1,0,1,ids.length,...ids.flatMap((id)=>[id,0x11,0])]);
  const sosPayload=Buffer.from([scanIds.length,...scanIds.flatMap((id,i)=>[id,selectors[i]??0]),...spectral]);
  return Buffer.concat([Buffer.from([0xff,0xd8]),jpegSegment(progressive?0xc2:0xc0,sofPayload),jpegSegment(0xda,sosPayload)]);
 };
 assert.doesNotThrow(()=>jpegInfo(make([1,2,3],[1,2,3])),"a sequential scan may contain each declared component");
 assert.throws(()=>jpegInfo(make([1,2,3],[1,1,3])),/componente SOS desconocido o duplicado/,"duplicate SOS component IDs are invalid");
 assert.throws(()=>jpegInfo(make([1,2,3],[1,2,4])),/componente SOS desconocido o duplicado/,"SOS cannot reference a component absent from SOF");
 assert.throws(()=>jpegInfo(make([1,2,3],[1,2,3,4])),/número de componentes SOS inconsistente/,"SOS cannot contain more scans than the frame has components");
 assert.throws(()=>jpegInfo(make([1],[1],false,[1,63,0])),/parámetros espectrales SOS/,"sequential scans must use the full spectral range");
 assert.throws(()=>jpegInfo(make([1,2,3],[1,2,3],false,[0,63,0],[0x40,0,0])),/selector de tabla SOS/,"Huffman table selectors are limited to 0..3");
 assert.doesNotThrow(()=>jpegInfo(make([1],[1],true,[0,0,0])),"a progressive DC first scan is valid");
 assert.throws(()=>jpegInfo(make([1],[1],true,[0,63,0])),/parámetros espectrales SOS/,"progressive DC scans cannot include AC coefficients");
 assert.doesNotThrow(()=>jpegInfo(make([1],[1],true,[1,5,0])),"a progressive AC first scan is valid");
});
test("JPEG: valida segmentos, SOF, SOS y límites de dimensiones",()=>{
 const info=jpegInfo(tinyJpegHeader());
 assert.equal(info.width,1);assert.equal(info.height,1);assert.equal(info.components,1);
 assert.throws(()=>jpegInfo(Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe1,0xff,0xff])])),/segmento fuera de los límites/);
 assert.throws(()=>jpegInfo(tinyJpegHeader(0xffff,0xffff)),/dimensiones|límite/);
 const twelveBit=tinyJpegHeader();twelveBit[6]=12;
 assert.throws(()=>jpegInfo(twelveBit),/JPEG de 8 bits/);
 const zeroBit=tinyJpegHeader();zeroBit[6]=0;
 assert.throws(()=>jpegInfo(zeroBit),/JPEG de 8 bits/);
 assert.throws(()=>jpegInfo(tinyJpegHeader().subarray(0,-3)),/segmento fuera de los límites|SOS/);
});

test("JPEG: ICC APP2 exige el identificador completo terminado en NUL",()=>{
 const valid=Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,1,0x41,0x42])]);
 assert.deepEqual(jpegInfo(jpegWithSegmentBeforeSos(0xe2,valid)).icc,Buffer.from([0x41,0x42]));
 const missingNul=Buffer.concat([Buffer.from("ICC_PROFILEX","latin1"),Buffer.from([1,1,0x41,0x42])]);
 assert.throws(()=>jpegInfo(jpegWithSegmentBeforeSos(0xe2,missingNul)),/ICC APP2/);
 const truncated=Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,1])]);
 assert.throws(()=>jpegInfo(jpegWithSegmentBeforeSos(0xe2,truncated)),/ICC APP2/);
});

test("JPEG: rechaza firmas ICC APP2 truncadas incluso antes del byte NUL",()=>{
 const signature=Buffer.from("ICC_PROFILE","latin1");
 for(let length=1;length<signature.length;length++){
  const truncated=signature.subarray(0,length);
  assert.throws(
   ()=>jpegInfo(jpegWithSegmentBeforeSos(0xe2,truncated)),
   /ICC APP2/,
   "un prefijo truncado de ICC_PROFILE no debe tratarse como un APP2 ajeno"
  );
 }
});
test("JPEG: Adobe YCCK invierte CMY después de decodificar YCbCr",()=>{
 const jpeg=tinyAdobeYcckJpeg();
 assert.equal(jpegInfo(jpeg).adobeTransform,2);
 assert.deepEqual([...decodeJpeg(jpeg).data],[127,127,127,127],
  "neutral YCCK samples must decode to the inverted CMYK channels, not RGB-like values");
});

test("JPEG/ICC/PDF: Adobe YCCK transforma CMYK de origen al perfil ICC de salida",()=>{
 const sourceProfile=buildMinimalPdfxOutputProfile(2);
 const destinationProfile=buildMinimalPdfxOutputProfile(4);
 const iccPayload=Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,1]),sourceProfile]);
 const jpeg=insertJpegSegmentBeforeSos(tinyAdobeYcckJpeg(),0xe2,iccPayload);
 const decoded=decodeJpeg(jpeg);
 const expected=new ColorTransform(
  IccProfile.parse(sourceProfile),IccProfile.parse(destinationProfile),
 ).convertBytes(decoded.data);
 const doc=new PdfDocument({
  profile:"cmyk",iccCmyk:destinationProfile,requireIccColorManagement:true,
  colorManagement:{cmykProfile:destinationProfile},compress:false,
 });
 doc.image(jpeg,{width:72,height:72});
 const report=doc.report(), pdf=doc.toBuffer(), latin=pdf.toString("latin1");
 assert.equal(report.images[0].colorSpace,"CMYK (ICCBased)");
 assert.equal(report.images[0].converted,true);
 const actual=findPdfImageStream(pdf,"/ColorSpace /CSICC");
 assert.equal(actual.length,expected.length,"PDF CMYK image XObject length must match the ICC-converted pixel buffer");
 assert.deepEqual([...actual],[...expected],
  "PDF CMYK samples must equal the source-to-output ICC transform of decoded YCCK channels");
});
test("JPEG/ICC: reconstruye perfiles APP2 fragmentados fuera de orden",()=>{
 const profile=buildMinimalPdfxOutputProfile(2);
 const split=Math.floor(profile.length/2);
 const part1=Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,2]),profile.subarray(0,split)]);
 const part2=Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([2,2]),profile.subarray(split)]);
 // Insertar el fragmento 2 primero prueba que la reconstrucción usa sequence,
 // no el orden físico de los marcadores APP2.
 let jpeg=insertJpegSegmentBeforeSos(tinyAdobeYcckJpeg(),0xe2,part2);
 jpeg=insertJpegSegmentBeforeSos(jpeg,0xe2,part1);
 assert.ok(jpegInfo(jpeg).icc?.equals(profile),
  "los fragmentos ICC válidos deben concatenarse en orden de secuencia");
});
test("JPEG/ICC: rechaza conjuntos APP2 incompletos, duplicados o inconsistentes",()=>{
 const profile=buildMinimalPdfxOutputProfile(2), split=Math.floor(profile.length/2);
 const part=(sequence,count,data)=>Buffer.concat([
  Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([sequence,count]),data
 ]);
 const base=tinyAdobeYcckJpeg();
 const cases=[
  [part(1,2,profile.subarray(0,split))],
  [part(1,2,profile.subarray(0,split)),part(1,2,profile.subarray(split))],
  [part(1,2,profile.subarray(0,split)),part(2,3,profile.subarray(split))],
  [part(0,2,profile.subarray(0,split)),part(2,2,profile.subarray(split))],
  [part(3,2,profile)],
 ];
 for(const segments of cases){
  let jpeg=base;
  for(const segment of segments) jpeg=insertJpegSegmentBeforeSos(jpeg,0xe2,segment);
  assert.throws(()=>jpegInfo(jpeg),/ICC APP2/,
   "un conjunto ICC APP2 inválido no debe descartarse silenciosamente");
 }
});
test("JPEG/ICC/PDF: Adobe YCCK reconstruye ICC APP2 fragmentado antes de emitir RGB",()=>{
 const sourceProfile=buildMinimalPdfxOutputProfile(2);
 const split=Math.floor(sourceProfile.length/2);
 const first=Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,2]),sourceProfile.subarray(0,split)]);
 const second=Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([2,2]),sourceProfile.subarray(split)]);
 let jpeg=insertJpegSegmentBeforeSos(tinyAdobeYcckJpeg(),0xe2,second);
 jpeg=insertJpegSegmentBeforeSos(jpeg,0xe2,first);
 const info=jpegInfo(jpeg);
 assert.ok(info.icc?.equals(sourceProfile),"JPEG APP2 chunks must reassemble the complete source ICC profile");
 const decoded=decodeJpeg(jpeg);
 const expected=new ColorTransform(
  IccProfile.parse(sourceProfile),IccProfile.parse(buildSrgbProfile()),
 ).convertBytes(decoded.data);
 const doc=new PdfDocument({profile:"pdf",colorManagement:{cmykProfile:sourceProfile},compress:false});
 doc.image(jpeg,{width:72,height:72});
 const report=doc.report(), pdf=doc.toBuffer(), latin=pdf.toString("latin1");
 assert.equal(report.images[0].colorSpace,"RGB");
 assert.equal(report.images[0].converted,true);
 const actual=findPdfImageStream(pdf,"/ColorSpace /DeviceRGB");
 assert.equal(actual.length,expected.length,"PDF RGB image XObject length must match the ICC-converted pixel buffer");
 assert.deepEqual([...actual],[...expected],
  "PDF RGB samples must be produced by the embedded CMYK source profile, not by an unprofiled fallback");
});
test("JPEG/PDF: mide TAC de CMYK conservado sin recomprimir el DCT",()=>{
 const jpeg=tinyAdobeYcckJpeg(), decoded=decodeJpeg(jpeg).data;
 let maximum=0;
 for(let i=0;i+3<decoded.length;i+=4) maximum=Math.max(maximum,decoded[i]+decoded[i+1]+decoded[i+2]+decoded[i+3]);
 const expected=Math.ceil(maximum/255*100);
 const doc=new PdfDocument({profile:"cmyk",compress:false});
 doc.image(jpeg,{width:72,height:72});
 const report=doc.report(), pdf=doc.toBuffer();
 assert.equal(report.images[0].converted,false,"same-space CMYK JPEG should remain DCT-compressed");
 assert.equal(report.images[0].tac,expected,"preflight must report the decoded CMYK pixel TAC");
 assert.ok(pdf.includes(jpeg),"the original JPEG bytes must be embedded unchanged");
 assert.ok(pdf.toString("latin1").includes("/Filter /DCTDecode"));
 assert.equal(report.warnings.some(w=>w.includes("No se pudo medir el TAC")),false);
});
test("JPEG/PDF: informa TAC no disponible cuando falla la decodificación del CMYK conservado",()=>{
 const jpeg=Buffer.from(tinyAdobeYcckJpeg());
 const sos=jpeg.indexOf(Buffer.from([0xff,0xda]));
 assert.notEqual(sos,-1);
 const scanLength=jpeg.readUInt16BE(sos+2);
 const scanStart=sos+2+scanLength;
 jpeg[scanStart]=0x80; // no existe un código Huffman válido para este prefijo en el fixture mínimo
 assert.equal(jpegInfo(jpeg).components,4,"the JPEG header remains readable and eligible for direct DCT embedding");
 assert.throws(()=>decodeJpeg(jpeg),/Huffman|JPEG/,"the test fixture must fail only when entropy decoding is attempted");
 const doc=new PdfDocument({profile:"cmyk",compress:false});
 doc.image(jpeg,{width:72,height:72});
 const report=doc.report(), pdf=doc.toBuffer();
 assert.equal(report.images[0].converted,false,"a retained DCT stream must not be silently converted");
 assert.equal(report.images[0].tac,null,"an undecodable raster must never produce a fabricated TAC");
 assert.ok(report.warnings.some(w=>w.includes("No se pudo medir el TAC del JPEG CMYK conservado")),
  "the preflight warning must explain why the TAC is unavailable");
 assert.ok(pdf.includes(jpeg),"preflight failure must not rewrite the retained JPEG bytes");
});
test("JPEG/PDF: Adobe YCCK conserva el color CMYK al convertir la imagen a RGB",()=>{
 const jpeg=tinyAdobeYcckJpeg();
 const doc=new PdfDocument({profile:"pdf",compress:false});
 doc.image(jpeg,{width:72,height:72});
 const report=doc.report(), pdf=doc.toBuffer(), latin=pdf.toString("latin1");
 assert.equal(report.images[0].colorSpace,"RGB");
 assert.equal(report.images[0].converted,true);
 const samples=findPdfImageStream(pdf,"/ColorSpace /DeviceRGB");
 assert.equal(samples.length,3,"one RGB pixel in the image XObject must occupy exactly three bytes");
 assert.deepEqual([...samples],[64,64,64],
  "the PDF stream must contain RGB samples converted from the decoded YCCK CMYK values");
});
test("JPEG: exige marcadores RST consecutivos y relleno correcto en los intervalos",()=>{
 const quant=Buffer.from([0,...Array(64).fill(1)]);
 const counts=[1,...Array(15).fill(0)];
 const huffman=Buffer.from([0,...counts,0,0x10,...counts,0]);
 const sof=Buffer.from([8,0,8,0,16,1,1,0x11,0]);
 const sos=Buffer.from([1,1,0,0,63,0]);
 const make=(entropy)=>Buffer.concat([
  Buffer.from([0xff,0xd8]),jpegSegment(0xc0,sof),jpegSegment(0xdb,quant),
  jpegSegment(0xc4,huffman),jpegSegment(0xdd,Buffer.from([0,1])),
  jpegSegment(0xda,sos),Buffer.from(entropy)
 ]);
 const valid=make([0x3f,0xff,0xd0,0x3f,0xff,0xd9]);
 assert.equal(decodeJpeg(valid).data.length,16*8);
 assert.throws(()=>decodeJpeg(make([0x3f,0x3f,0xff,0xd9])),
  /falta el marcador de reinicio/,"decoder must not scan past unexpected entropy bytes");
 assert.throws(()=>decodeJpeg(make([0x3f,0xff,0xd1,0x3f,0xff,0xd9])),
  /secuencia de marcadores de reinicio incorrecta/,"the first restart marker in each scan must be RST0");
 assert.throws(()=>decodeJpeg(make([0x3e,0xff,0xd0,0x3f,0xff,0xd9])),
  /bits de relleno no válidos/,"unused entropy bits before a restart marker must be all ones");
 assert.throws(()=>decodeJpeg(tinyDecodableJpeg(Buffer.from([0x3f,0xff,0xd0,0xff,0xd9]))),
  /marcador de reinicio fuera del intervalo DRI/,"a restart marker must not appear when no DRI interval is active");
});
test("JPEG: valida tablas de cuantización y segmentos DRI/SOS",()=>{
 assert.throws(()=>decodeJpeg(jpegWithSegmentBeforeSos(0xdb,Buffer.alloc(0))),/segmento DQT vacío/);
 assert.throws(()=>decodeJpeg(jpegWithSegmentBeforeSos(0xc4,Buffer.alloc(0))),/segmento DHT vacío/);
 const badPrecision=jpegWithSegmentBeforeSos(0xdb,Buffer.from([0x20,...Array(64).fill(1)]));
 assert.throws(()=>decodeJpeg(badPrecision),/selector de cuantización no válido/);
 const truncated=jpegWithSegmentBeforeSos(0xdb,Buffer.from([0,...Array(10).fill(1)]));
 assert.throws(()=>decodeJpeg(truncated),/tabla de cuantización truncada/);
 const zero=jpegWithSegmentBeforeSos(0xdb,Buffer.from([0,...Array(64).fill(1).map((v,i)=>i===4?0:v)]));
 assert.throws(()=>decodeJpeg(zero),/valores de cuantización deben ser distintos de cero/);
 const badDri=jpegWithSegmentBeforeSos(0xdd,Buffer.from([0]));
 assert.throws(()=>decodeJpeg(badDri),/longitud DRI no válida/);
 const badSos=Buffer.from(tinyJpegHeader());badSos[20]=2;
 assert.throws(()=>decodeJpeg(badSos),/componente SOS desconocido o duplicado/);
 assert.throws(()=>decodeJpeg(tinyJpegHeader()),/falta la tabla de cuantización requerida/);
 const valid=tinyDecodableJpeg();
 assert.deepEqual(decodeJpeg(valid).data,Uint8Array.from([128]));
 const heavySof=Buffer.from([8,0,183,255,255,4,1,0x11,0,2,0x11,0,3,0x11,0,4,0x11,0]);
 const heavySos=Buffer.from([4,1,0,2,0,3,0,4,0,0,63,0]);
 const heavyJpeg=Buffer.concat([Buffer.from([0xff,0xd8]),jpegSegment(0xc0,heavySof),jpegSegment(0xda,heavySos)]);
 assert.throws(()=>decodeJpeg(heavyJpeg),/memoria de decodificación excede el límite/,"un JPEG CMYK 4:4:4 de casi 12 MP no debe reservar más de 180 MiB");
 assert.throws(()=>decodeJpeg(tinyDecodableJpeg(Buffer.from([0xff,0xd9]))),/flujo de entropía truncado|scan terminó antes/);
 assert.throws(()=>decodeJpeg(tinyDecodableJpeg(Buffer.from([0xff,0x00,0xff,0x00,0xff,0xd9]))),/código Huffman no definido/);
});
test("JPEG: rechaza ejecuciones ZRL AC que exceden el bloque",()=>{
 const quant=Buffer.from([0,...Array(64).fill(1)]);
 const dcCounts=[1,...Array(15).fill(0)];
 const acCounts=[1,1,...Array(14).fill(0)];
 const dht=Buffer.from([0,...dcCounts,0,0x10,...acCounts,0xf0,0x00]);
 let jpeg=jpegWithSegmentBeforeSos(0xdb,quant);
 jpeg=insertJpegSegmentBeforeSos(jpeg,0xc4,dht);
 // DC code 0, then four one-bit ZRL codes (0); the final EOB (10)
 // is unreachable because the fourth ZRL would advance beyond coefficient 63.
 jpeg=Buffer.concat([jpeg,Buffer.from([0x05,0xff,0xd9])]);
 assert.throws(()=>decodeJpeg(jpeg),/ZRL AC excede el bloque/);
});
test("JPEG: rechaza tablas Huffman truncadas, sobreasignadas e identificadores inválidos",()=>{
 const over=Array(16).fill(0);over[0]=3;
 assert.throws(()=>decodeJpeg(jpegWithDht(over,[0,1,2])),/Huffman sobreasignada/);
 const complete=Array(16).fill(0);complete[0]=2;
 assert.throws(()=>decodeJpeg(jpegWithDht(complete,[0,1])),/código de relleno reservado/);
 const quantized=jpegWithSegmentBeforeSos(0xdb,Buffer.from([0,...Array(64).fill(1)]));
 assert.throws(()=>decodeJpeg(quantized),/tabla Huffman requerida no definida/);
 const truncated=Array(16).fill(0);truncated[0]=2;
 assert.throws(()=>decodeJpeg(jpegWithDht(truncated,[])),/símbolos de tabla Huffman truncados/);
 assert.throws(()=>decodeJpeg(jpegWithDht([1,...Array(15).fill(0)],[0],0x40)),/identificador de tabla Huffman/);
 assert.throws(()=>decodeJpeg(jpegWithDht([1,...Array(15).fill(0)],[12])),/categoría DC Huffman fuera del rango/);
 assert.throws(()=>decodeJpeg(jpegWithDht([1,...Array(15).fill(0)],[0x0b],0x10)),/símbolo AC Huffman no válido/);
 assert.throws(()=>decodeJpeg(jpegWithDht([1,...Array(15).fill(0)],[0x10],0x10)),/símbolo AC Huffman no válido/);
});
test("JPEG: rechaza recuentos de componentes no soportados antes de decodificar",()=>{
 const makeHeader=(components,duplicateIds=false)=>{
  const sof=Buffer.alloc(2+8+3*components);
  sof.set([0xff,0xc0]);sof.writeUInt16BE(8+3*components,2);
  sof[4]=8;sof.writeUInt16BE(3000,5);sof.writeUInt16BE(4000,7);sof[9]=components;
  for(let i=0;i<components;i++){const p=10+i*3;sof[p]=duplicateIds&&i>0?1:i+1;sof[p+1]=0x44;sof[p+2]=0;}
  const sos=Buffer.from([0xff,0xda,0,8,1,1,0,0,63,0]);
  return Buffer.concat([Buffer.from([0xff,0xd8]),sof,sos]);
 };
 for(const components of [2,5,16,255]){
  const jpeg=makeHeader(components);
  assert.throws(()=>jpegInfo(jpeg),/Número de componentes JPEG no soportado/);
  assert.throws(()=>decodeJpeg(jpeg),/Número de componentes JPEG no soportado/);
 }
 const excessiveSampling=makeHeader(4,false);
 assert.throws(()=>jpegInfo(excessiveSampling),/MCU no puede contener más de 10 bloques/);
 const duplicateComponents=makeHeader(3,true);
 assert.throws(()=>jpegInfo(duplicateComponents),/identificador de componente SOF duplicado/);
});
test("BMP V5: extrae perfiles ICC incrustados y los aplica en CMYK estricto",()=>{
 const sourceProfile=buildSrgbProfile(),destinationProfile=buildMinimalPdfxOutputProfile(2);
 const bmp=tinyBmpV5(sourceProfile),decoded=decodeBmp(bmp);
 assert.ok(decoded.icc?.equals(sourceProfile),"BITMAPV5HEADER must expose the embedded ICC bytes");
 const expected=new ColorTransform(IccProfile.parse(sourceProfile),IccProfile.parse(destinationProfile))
  .convertColor([1,0,0]).map(value=>Math.round(value*255));
 const doc=new PdfDocument({profile:"cmyk",iccCmyk:destinationProfile,requireIccColorManagement:true,compress:false});
 doc.image(bmp,{width:72,height:72});
 const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
 assert.equal(report.images[0].converted,true);
 assert.equal(report.images[0].colorSpace,"CMYK (ICCBased)");
 const actual=findPdfImageStream(pdf,"/ColorSpace /CSICC");
 assert.deepEqual([...actual],expected,"BMP raster must use its embedded source profile for RGB-to-CMYK conversion");
});
test("BMP V5: mapea bV5Intent a ICC y aplica la intención a los píxeles",()=>{
 const codes=new Map([[1,"perceptual"],[2,"saturation"],[4,"relative"],[8,"absolute"]]);
 const output=buildMinimalPdfxOutputProfile(2);
 // Make each B2A intent visibly distinct so this verifies emitted pixels,
 // not merely the metadata returned by the decoder.
 for(const [tag,value] of [["B2A0",24],["B2A1",112],["B2A2",224]]){
  const offset=iccTagOffset(output,tag)+48+3*256;
  output.fill(value,offset,offset+32);
 }
 const doc=new PdfDocument({
  profile:"cmyk",iccCmyk:output,requireIccColorManagement:true,compress:false,
 });
 const expectedByIntent=[];
 for(const [code,intent] of codes){
  const bmp=tinyBmpV5(buildSrgbProfile(),{intent:code});
  const decoded=decodeBmp(bmp);
  assert.equal(decoded.renderingIntent,intent,"bV5Intent " + code + " must map to " + intent);
  expectedByIntent.push(new ColorTransform(
   IccProfile.parse(buildSrgbProfile()),IccProfile.parse(output),
   {intent,blackPointCompensation:intent==="relative"},
  ).convertColor([1,0,0]).map(value=>Math.round(value*255)));
  doc.image(bmp,{width:72,height:72});
 }
 const pdf=doc.toBuffer();
 assert.equal(doc.report().images.length,4,"all four intent-tagged BMPs must remain separate raster images");
 expectedByIntent.forEach((expected,index)=>{
  assert.deepEqual([...findPdfImageStream(pdf,"/ColorSpace /CSICC",index)],expected,
   "BMP intent index " + index + " must select its own ICC B2A transform, without cache collisions");
 });
 const unspecified=decodeBmp(tinyBmpV5(buildSrgbProfile()));
 assert.equal(unspecified.renderingIntent,undefined,"zero bV5Intent preserves the document-level default");
 const globalIntentDoc=new PdfDocument({
  profile:"cmyk",iccCmyk:output,requireIccColorManagement:true,compress:false,
  colorManagement:{intent:"perceptual"},
 });
 globalIntentDoc.image(tinyBmpV5(buildSrgbProfile()),{width:72,height:72});
 const expectedGlobalIntent=new ColorTransform(
  IccProfile.parse(buildSrgbProfile()),IccProfile.parse(output),
  {intent:"perceptual",blackPointCompensation:false},
 ).convertColor([1,0,0]).map(value=>Math.round(value*255));
 assert.deepEqual([...findPdfImageStream(globalIntentDoc.toBuffer(),"/ColorSpace /CSICC")],expectedGlobalIntent,
  "zero bV5Intent must inherit the document-level rendering intent");
 for(const invalid of [3,5,7,9,0xffffffff]){
  assert.throws(()=>decodeBmp(tinyBmpV5(buildSrgbProfile(),{intent:invalid})),/bV5Intent no válido/,
   "unknown bV5Intent " + invalid + " must be rejected rather than guessed");
 }
 const explicitNoBpc=new PdfDocument({
  profile:"cmyk",iccCmyk:output,requireIccColorManagement:true,compress:false,
  colorManagement:{blackPointCompensation:false},
 });
 const relativeBmp=tinyBmpV5(buildSrgbProfile(),{intent:4});
 explicitNoBpc.image(relativeBmp,{width:72,height:72});
 const expectedNoBpc=new ColorTransform(
  IccProfile.parse(buildSrgbProfile()),IccProfile.parse(output),
  {intent:"relative",blackPointCompensation:false},
 ).convertColor([1,0,0]).map(value=>Math.round(value*255));
 assert.deepEqual([...findPdfImageStream(explicitNoBpc.toBuffer(),"/ColorSpace /CSICC")],expectedNoBpc,
  "an explicit document BPC setting must override the per-intent default");
});

test("BMP V4: respeta LCS_CALIBRATED_RGB y no asume sRGB",()=>{
 const b=Buffer.alloc(126);b.write("BM",0,"ascii");b.writeUInt32LE(b.length,2);b.writeUInt32LE(122,10);b.writeUInt32LE(108,14);
 b.writeInt32LE(1,18);b.writeInt32LE(1,22);b.writeUInt16LE(1,26);b.writeUInt16LE(24,28);b.writeUInt32LE(0,30);b.writeUInt32LE(4,34);
 b.writeUInt32LE(0,70);
 const endpoints=[0.4360747,0.2225045,0.0139322,0.3850649,0.7168786,0.0971045,0.1430804,0.0606169,0.7141733];
 endpoints.forEach((value,index)=>b.writeInt32LE(Math.round(value*1073741824),74+index*4));
 [2.2,2.0,1.8].forEach((value,index)=>b.writeUInt32LE(Math.round(value*65536),110+index*4));
 b[122]=64;b[123]=128;b[124]=192;
 const decoded=decodeBmp(b);
 assert.ok(decoded.icc,"V4 calibrated RGB must synthesize a source ICC profile");
 const profile=IccProfile.parse(decoded.icc);
 assert.equal(profile.space,"RGB ");
 assert.ok(profile.toXyz([192/255,128/255,64/255],"relative").every(Number.isFinite));
 const srgb=Buffer.from(b);srgb.writeUInt32LE(0x73524742,70);
 assert.equal(decodeBmp(srgb).icc,undefined,"V4 LCS_sRGB must not synthesize a calibrated profile");
 const embedded=Buffer.from(b);embedded.writeUInt32LE(0x4d424544,70);
 assert.throws(()=>decodeBmp(embedded),/V4 no contiene offsets de perfil ICC/);
 const linked=Buffer.from(b);linked.writeUInt32LE(0x4c494e4b,70);
 assert.throws(()=>decodeBmp(linked),/V4 no contiene offsets de perfil ICC/);
});
test("BMP V5: convierte LCS_CALIBRATED_RGB desde endpoints XYZ y gamma por canal",()=>{
 const destination=buildMinimalPdfxOutputProfile(2);
 const bmp=tinyBmpV5(Buffer.alloc(0),{colorSpace:0});
 const endpoints=[0.4360747,0.2225045,0.0139322,0.3850649,0.7168786,0.0971045,0.1430804,0.0606169,0.7141733];
 endpoints.forEach((value,index)=>bmp.writeInt32LE(Math.round(value*1073741824),74+index*4));
 const gamma=[2.2,2.0,1.8];
 gamma.forEach((value,index)=>bmp.writeUInt32LE(Math.round(value*65536),110+index*4));
 bmp[138]=64;bmp[139]=128;bmp[140]=192;
 const decoded=decodeBmp(bmp);
 assert.ok(decoded.icc);
 assert.equal(IccProfile.parse(decoded.icc).space,"RGB ");
 const expected=new ColorTransform(IccProfile.parse(decoded.icc),IccProfile.parse(destination))
  .convertColor([192/255,128/255,64/255]).map(value=>Math.round(value*255));
 const doc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 doc.image(bmp,{width:72,height:72});
 assert.deepEqual([...findPdfImageStream(doc.toBuffer(),"/ColorSpace /CSICC")],expected,
  "calibrated BMP V5 must use per-channel gamma and XYZ endpoints for RGB-to-CMYK");
 // CIEXYZ 2.30 es un formato con signo: gamuts válidos pueden tener componentes XYZ negativos.
 const wideGamut=tinyBmpV5(Buffer.alloc(0),{colorSpace:0});
 const signedEndpoints=[0.5,0.25,-0.05,0.3,0.7,0.1,0.15,0.05,0.75];
 signedEndpoints.forEach((value,index)=>wideGamut.writeInt32LE(Math.round(value*1073741824),74+index*4));
 gamma.forEach((value,index)=>wideGamut.writeUInt32LE(Math.round(value*65536),110+index*4));
 const signedProfile=IccProfile.parse(decodeBmp(wideGamut).icc);
 assert.equal(signedProfile.space,"RGB ");
 assert.ok(signedProfile.toXyz([1,0,0],"relative").every(Number.isFinite),
  "signed CIEXYZ endpoints must produce a usable matrix/TRC profile");
 const badGamma=Buffer.from(bmp);badGamma.writeUInt32LE(0,110);
 assert.throws(()=>decodeBmp(badGamma),/gammas 16.16 positivos/);
 const badEndpoints=Buffer.from(bmp);for(let i=0;i<9;i++)badEndpoints.writeInt32LE(0,74+i*4);
 assert.throws(()=>decodeBmp(badEndpoints),/punto blanco XYZ válido/);
 const ignoredProfileOffsets=tinyBmpV5(Buffer.alloc(0),{colorSpace:0,profileData:1,profileSize:1});
 endpoints.forEach((value,index)=>ignoredProfileOffsets.writeInt32LE(Math.round(value*1073741824),74+index*4));
 gamma.forEach((value,index)=>ignoredProfileOffsets.writeUInt32LE(Math.round(value*65536),110+index*4));
 assert.ok(decodeBmp(ignoredProfileOffsets).icc,"profileData/profileSize are ignored for LCS_CALIBRATED_RGB");
});

test("BMP V5: acepta espacios de color conocidos y perfiles ICC incrustados",()=>{
 const profile=buildSrgbProfile();
 const srgb=tinyBmpV5(profile,{colorSpace:0x73524742});
 assert.equal(decodeBmp(srgb).icc,undefined,"LCS_sRGB is explicit and profile offsets are ignored for this color-space type");
 const windowsDefault=tinyBmpV5(profile,{colorSpace:0x57696e20});
 assert.equal(decodeBmp(windowsDefault).icc,undefined,"LCS_WINDOWS_COLOR_SPACE is documented as the Windows default sRGB space and profile offsets are ignored");
 const unknown=tinyBmpV5(profile,{colorSpace:0x12345678});
 assert.throws(()=>decodeBmp(unknown),/espacio de color no soportado/,
  "unknown V5 spaces must not be silently treated as sRGB");
 assert.ok(decodeBmp(tinyBmpV5(profile)).icc?.equals(profile),
  "PROFILE_EMBEDDED must continue to expose the embedded ICC bytes");
 const destinationProfile=buildMinimalPdfxOutputProfile(2);
 const expected=new ColorTransform(IccProfile.parse(buildSrgbProfile()),IccProfile.parse(destinationProfile))
  .convertColor([1,0,0]).map(value=>Math.round(value*255));
 const strict=new PdfDocument({profile:"cmyk",iccCmyk:destinationProfile,requireIccColorManagement:true,compress:false});
 strict.image(srgb,{width:72,height:72});
 const actual=findPdfImageStream(strict.toBuffer(),"/ColorSpace /CSICC");
 assert.deepEqual([...actual],expected,"explicit LCS_sRGB must use the standard sRGB source transform in strict CMYK output");

});
test("BMP V5: rechaza perfiles enlazados y offsets/tamaños ICC malformados",()=>{
 const profile=buildSrgbProfile();
 assert.throws(()=>decodeBmp(tinyBmpV5(profile,{colorSpace:0x4c494e4b})),/perfil ICC enlazado no soportado/);
 assert.throws(()=>decodeBmp(tinyBmpV5(profile,{profileData:124})),/perfil ICC incrustado fuera de límites/);
 assert.throws(()=>decodeBmp(tinyBmpV5(profile,{profileSize:profile.length+1,declaredSize:142+profile.length})),/perfil ICC incrustado fuera de límites/);
});
test("BMP: rechaza tamaños DIB desconocidos en lugar de interpretar offsets de máscaras ambiguos",()=>{
 for(const headerSize of [41,51,53,55,57,64,107,109,123,125]){
  const pixelOffset=14+headerSize,b=Buffer.alloc(pixelOffset+4);
  b.write("BM",0,"ascii");b.writeUInt32LE(b.length,2);b.writeUInt32LE(pixelOffset,10);b.writeUInt32LE(headerSize,14);
  b.writeInt32LE(1,18);b.writeInt32LE(1,22);b.writeUInt16LE(1,26);b.writeUInt16LE(24,28);
  b.writeUInt32LE(0,30);b.writeUInt32LE(4,34);b[pixelOffset+2]=255;
  assert.throws(()=>decodeBmp(b),/tamaño de cabecera DIB no reconocido/,
   "unsupported DIB header size "+headerSize+" must not be parsed using Windows V2/V3/V5 offsets");
 }
 assert.deepEqual([...decodeBmp(tinyBmp()).data],[255,0,0],
  "the standard 40-byte BITMAPINFOHEADER remains supported");
 assert.deepEqual([...decodeBmp(tinyBmp32Bitfields()).data],[255,0,0],
  "the standard 56-byte BITMAPV3INFOHEADER remains supported");
});
test("BMP: decodifica una imagen RGB y rechaza datos truncados",()=>{
 const bmp=tinyBmp();assert.equal(isBmp(bmp),true);
 assert.deepEqual([...decodeBmp(bmp).data],[255,0,0]);
 assert.throws(()=>decodeBmp(bmp.subarray(0,bmp.length-1)),/BMP/);
});
test("BMP: BI_RGB 32-bit ignora el byte reservado y BI_BITFIELDS respeta alpha explícito",()=>{
 const reserved=tinyBmp32(64),plain=decodeBmp(reserved);
 assert.deepEqual([...plain.data],[255,0,0]);
 assert.equal(plain.alpha,null,"el cuarto byte BI_RGB no define transparencia");
 const masked=decodeBmp(tinyBmp32Bitfields(128));
 assert.deepEqual([...masked.data],[255,0,0]);
 assert.deepEqual([...masked.alpha],[128],"la máscara alpha BI_BITFIELDS debe conservarse");
 const legacy=Buffer.alloc(74);legacy.write("BM",0,"ascii");legacy.writeUInt32LE(74,2);legacy.writeUInt32LE(70,10);legacy.writeUInt32LE(40,14);
 legacy.writeInt32LE(1,18);legacy.writeInt32LE(1,22);legacy.writeUInt16LE(1,26);legacy.writeUInt16LE(32,28);legacy.writeUInt32LE(3,30);
 legacy.writeUInt32LE(4,34);legacy.writeUInt32LE(0x00ff0000,54);legacy.writeUInt32LE(0x0000ff00,58);legacy.writeUInt32LE(0x000000ff,62);
 legacy.writeUInt32LE(0xff000000,66);legacy[70]=0;legacy[71]=0;legacy[72]=255;legacy[73]=128;
 const legacyDecoded=decodeBmp(legacy);
 assert.deepEqual([...legacyDecoded.data],[255,0,0]);
 assert.equal(legacyDecoded.alpha,null,"un cuarto DWORD externo a BITMAPINFOHEADER no declara una máscara alpha");
});
test("BMP: limita dimensiones y valida paletas y profundidad",()=>{
 const huge=tinyBmp();huge.writeInt32LE(0x7fffffff,18);huge.writeInt32LE(0x7fffffff,22);
 assert.throws(()=>decodeBmp(huge),/dimensiones|límite/);
 const bad=tinyBmp();bad.writeUInt16LE(7,28);
 assert.throws(()=>decodeBmp(bad),/profundidad/);
});
test("GIF: decodifica un cuadro LZW válido y rechaza bloques truncados",()=>{
 const gif=tinyGif();
 assert.equal(isGif(gif),true);
 assert.deepEqual([...decodeGif(gif).data],[255,0,0]);
 const comment=Buffer.from([0x21,0xfe,3,0x61,0x62,0x63,0]);
 const withComment=Buffer.concat([gif.subarray(0,19),comment,gif.subarray(19)]);
 assert.deepEqual([...decodeGif(withComment).data],[255,0,0],
  "GIF comment extension blocks must be skipped without concatenating unused payload bytes");
 const truncatedComment=Buffer.concat([gif.subarray(0,19),Buffer.from([0x21,0xfe,3,0x61])]);
 assert.throws(()=>decodeGif(truncatedComment),/subbloque truncado/,"ignored extensions must still reject truncated sub-blocks");
 assert.throws(()=>decodeGif(gif.subarray(0,gif.length-2)),/subbloque truncado|terminador de subbloques|LZW incompleto/);
 assert.throws(()=>decodeGif(Buffer.from("GIF89a","ascii")),/GIF válido/);
});
test("GIF: conserva transparencia del control gráfico y del lienzo parcial",()=>{
 const base=tinyGif();
 const gce=Buffer.from([0x21,0xf9,4,1,0,0,0,0]);
 const transparent=Buffer.concat([base.subarray(0,19),gce,base.subarray(19)]);
 assert.deepEqual([...decodeGif(transparent).alpha],[0]);
 for (let disposal=0;disposal<=3;disposal++) {
  const control=Buffer.from([0x21,0xf9,4,(disposal<<2)|1,0,0,0,0]);
  const valid=Buffer.concat([base.subarray(0,19),control,base.subarray(19)]);
  assert.deepEqual([...decodeGif(valid).alpha],[0],"GIF disposal methods 0-3 are valid");
 }
 for (const packed of [0x20,0x80,0xe1]) {
  const control=Buffer.from([0x21,0xf9,4,packed,0,0,0,0]);
  const invalid=Buffer.concat([base.subarray(0,19),control,base.subarray(19)]);
  assert.throws(()=>decodeGif(invalid),/bits reservados/,"reserved Graphic Control Extension bits must be zero");
 }
 for (const disposal of [4,5,6,7]) {
  const control=Buffer.from([0x21,0xf9,4,disposal<<2,0,0,0,0]);
  const invalid=Buffer.concat([base.subarray(0,19),control,base.subarray(19)]);
  assert.throws(()=>decodeGif(invalid),/método de disposición reservado/);
 }
 const plainText=Buffer.from([0x21,0x01,0x0c,...Array(12).fill(0),0]);
 const consumed=Buffer.concat([base.subarray(0,19),gce,plainText,base.subarray(19)]);
 assert.equal(decodeGif(consumed).alpha,null,
  "a pending graphic control extension is consumed by a plain-text graphic block, not leaked to the next image");
 const partial=Buffer.from(base);partial.writeUInt16LE(2,6);partial.writeUInt16LE(1,20);
 const decoded=decodeGif(partial);
 assert.deepEqual([...decoded.alpha],[0,255]);
});
test("GIF: rechaza dimensiones abusivas y códigos LZW inválidos",()=>{
 const huge=tinyGif();huge.writeUInt16LE(0xffff,6);huge.writeUInt16LE(0xffff,8);
 assert.throws(()=>decodeGif(huge),/dimensiones|límite/);
 const bad=tinyGif();bad[bad.length-4]=0xff;
 assert.throws(()=>decodeGif(bad),/GIF dañado/);
 const outside=tinyGif();outside.writeUInt16LE(1,20);
 assert.throws(()=>decodeGif(outside),/excede el lienzo/);
 const hugeCompressed=Buffer.from(tinyGif());
 const imageData=hugeCompressed.indexOf(Buffer.from([2,2,0x44,0x01,0]));
 assert.notEqual(imageData,-1);
 hugeCompressed[imageData+1]=255;
 assert.throws(()=>decodeGif(hugeCompressed),/subbloque truncado|datos comprimidos/);
});
test("PNG: rechaza perfiles iCCP malformados en vez de descartarlos",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
 const make=(profileChunk)=>Buffer.concat([
  signature,pngChunk("IHDR",header),pngChunk("iCCP",profileChunk),
  pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,255,0,0]))),pngChunk("IEND")
 ]);
 const invalidDeflate=make(Buffer.concat([Buffer.from("Test profile\0\0","latin1"),Buffer.from("not-zlib")]));
 assert.throws(()=>pngInfo(invalidDeflate),/iCCP comprimido no válido/);
 assert.throws(()=>decodePng(invalidDeflate),/iCCP comprimido no válido/);
 const validCompressed=require("node:zlib").deflateSync(Buffer.from("ICC profile payload"));
 const trailingBytes=make(Buffer.concat([
  Buffer.from("Test profile","latin1"),Buffer.from([0,0]),validCompressed,Buffer.from([0xde,0xad,0xbe,0xef]),
 ]));
 assert.throws(()=>pngInfo(trailingBytes),/datos sobrantes.*iCCP/,
  "pngInfo must reject bytes outside the single zlib stream in iCCP");
 assert.throws(()=>decodePng(trailingBytes),/datos sobrantes.*iCCP/,
  "decodePng must reject bytes outside the single zlib stream in iCCP");
 const concatenatedStreams=make(Buffer.concat([
  Buffer.from("Test profile","latin1"),Buffer.from([0,0]),validCompressed,
  require("node:zlib").deflateSync(Buffer.alloc(0)),
 ]));
 assert.throws(()=>pngInfo(concatenatedStreams),/datos sobrantes.*iCCP/,
  "a second concatenated zlib stream is not part of the iCCP profile");
 const invalidMethod=make(Buffer.concat([Buffer.concat([Buffer.from("Test profile\0","latin1"),Buffer.from([1])]),Buffer.from([0x78,0x9c,0x03,0x00])]));
 assert.throws(()=>decodePng(invalidMethod),/método de compresión iCCP/);
 const missingNameTerminator=make(Buffer.concat([Buffer.from("x".repeat(80),"latin1"),Buffer.from([0,0,0x78])]));
 assert.throws(()=>pngInfo(missingNameTerminator),/nombre de perfil iCCP/);
 const badName=make(Buffer.concat([Buffer.from("Test  profile\0\0","latin1"),require("node:zlib").deflateSync(Buffer.from("not an ICC profile"))]));
 assert.throws(()=>decodePng(badName),/nombre de perfil iCCP/);
});
test("PNG: valida CRC, límites de chunks, dimensiones y datos descomprimidos",()=>{
 const valid=tinyPng();
 assert.equal(pngInfo(valid).width,1);
 const decoded=decodePng(valid);
 assert.equal(decoded.width,1);assert.deepEqual([...decoded.data],[255,0,0]);
 const badCrc=tinyPng({badCrc:true});
 assert.throws(()=>decodePng(badCrc),/CRC incorrecto/);
 const truncated=valid.subarray(0,valid.length-5);
 assert.throws(()=>pngInfo(truncated),/truncada|IEND/);
 const huge=tinyPng({width:0xffffffff,height:0xffffffff});
 assert.throws(()=>decodePng(huge),/dimensiones|límite/);
 const wrongSize=tinyPng({raw:Buffer.from([0,255,0,0,0])});
 assert.throws(()=>decodePng(wrongSize),/tamaño de datos descomprimidos/);
 const badFilter=tinyPng({raw:Buffer.from([5,255,0,0])});
 assert.throws(()=>decodePng(badFilter),/filtro de fila/);
});
test("PNG: limita el número de chunks antes de crear estructuras de metadatos",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
 const ancillary=pngChunk("vpAg");
 const excessive=Buffer.concat([signature,pngChunk("IHDR",header),...Array(100_000).fill(ancillary),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,255,0,0]))),pngChunk("IEND")]);
 assert.throws(()=>pngInfo(excessive),/máximo de seguridad de 100000 chunks/);
 assert.throws(()=>decodePng(excessive),/máximo de seguridad de 100000 chunks/);
});

test("PNG: limita el pico combinado de memoria antes de inflar imágenes RGBA",()=>{
 const oversized=tinyPng({width:4000,height:3000,colorType:6,raw:Buffer.from([0])});
 assert.throws(()=>decodePng(oversized),/memoria de decodificación/);
 assert.deepEqual([...decodePng(tinyPng()).data],[255,0,0]);
});
test("PNG: aplica transparencia tRNS a escala de grises y RGB",()=>{
 const gray=Buffer.alloc(2);gray.writeUInt16BE(128);
 const grayHeader=Buffer.alloc(13);grayHeader.writeUInt32BE(1,0);grayHeader.writeUInt32BE(1,4);grayHeader[8]=8;grayHeader[9]=0;
 const grayPng=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk("IHDR",grayHeader),pngChunk("tRNS",gray),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,128]))),pngChunk("IEND")]);
 assert.deepEqual([...decodePng(grayPng).alpha],[0]);
 const rgbHeader=Buffer.alloc(13);rgbHeader.writeUInt32BE(1,0);rgbHeader.writeUInt32BE(1,4);rgbHeader[8]=8;rgbHeader[9]=2;
 const rgbPng=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk("IHDR",rgbHeader),pngChunk("tRNS",Buffer.from([0,255,0,0,0,0])),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,255,0,0]))),pngChunk("IEND")]);
 assert.deepEqual([...decodePng(rgbPng).alpha],[0]);
});
test("PNG: rechaza claves tRNS fuera del rango de muestras de 1/2/4/8 bits",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const make=(depth,colorType,key,raw)=>{
  const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=depth;header[9]=colorType;
  return Buffer.concat([signature,pngChunk("IHDR",header),pngChunk("tRNS",key),pngChunk("IDAT",require("node:zlib").deflateSync(raw)),pngChunk("IEND")]);
 };
 assert.throws(()=>decodePng(make(8,0,Buffer.from([1,0]),Buffer.from([0,0]))),/muestra transparente fuera de la profundidad/);
 assert.throws(()=>decodePng(make(8,2,Buffer.from([0,0,1,0,0,0]),Buffer.from([0,0,0,0]))),/muestra transparente fuera de la profundidad/);
 for(const [depth,invalid] of [[1,2],[2,4],[4,16]]) {
  const key=Buffer.alloc(2);key.writeUInt16BE(invalid);
  assert.throws(()=>decodePng(make(depth,0,key,Buffer.from([0,0]))),/muestra transparente fuera de la profundidad/);
 }
 assert.doesNotThrow(()=>decodePng(make(8,0,Buffer.from([0,255]),Buffer.from([0,255]))));
});
test("PNG: rechaza chunks críticos desconocidos e índices de paleta fuera de rango",()=>{
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
 const unknown=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk("IHDR",header),pngChunk("ABCD"),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,1,2,3]))),pngChunk("IEND")]);
 assert.throws(()=>decodePng(unknown),/chunk crítico desconocido/);
 const indexedHeader=Buffer.from(header);indexedHeader[9]=3;
 const badIndex=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk("IHDR",indexedHeader),pngChunk("PLTE",Buffer.from([255,0,0])),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,1]))),pngChunk("IEND")]);
 assert.throws(()=>decodePng(badIndex),/índice de paleta fuera de rango/);
});
test("PNG: pngInfo también rechaza longitudes tRNS inválidas",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const make=(colorType,transparency,palette=null)=>{
  const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=colorType;
  const chunks=[signature,pngChunk("IHDR",header)];
  if(palette) chunks.push(pngChunk("PLTE",palette));
  chunks.push(pngChunk("tRNS",transparency),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,0,0,0]))),pngChunk("IEND"));
  return Buffer.concat(chunks);
 };
 assert.throws(()=>pngInfo(make(0,Buffer.from([0]))),/longitud de tRNS incorrecta/);
 assert.throws(()=>pngInfo(make(2,Buffer.alloc(5))),/longitud de tRNS incorrecta/);
 assert.throws(()=>pngInfo(make(3,Buffer.alloc(0),Buffer.from([255,0,0]))),/longitud de tRNS incorrecta/);
 assert.throws(()=>pngInfo(make(3,Buffer.alloc(2),Buffer.from([255,0,0]))),/longitud de tRNS incorrecta/);
 const grayOutOfRange=Buffer.from([1,0]);
 const rgbOutOfRange=Buffer.from([0,0,1,0,0,0]);
 assert.throws(()=>pngInfo(make(0,grayOutOfRange)),/muestra transparente fuera de la profundidad/);
 assert.throws(()=>pngInfo(make(2,rgbOutOfRange)),/muestra transparente fuera de la profundidad/);
 const indexedHeader=Buffer.alloc(13);indexedHeader.writeUInt32BE(1,0);indexedHeader.writeUInt32BE(1,4);indexedHeader[8]=8;indexedHeader[9]=3;
 const missingPalette=Buffer.concat([signature,pngChunk("IHDR",indexedHeader),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,0]))),pngChunk("IEND")]);
 assert.throws(()=>pngInfo(missingPalette),/imágenes indexadas requieren una paleta \(chunk PLTE\)/);
});
test("PNG: rechaza chunks de metadatos duplicados y orden inválido",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=3;
 const idat=pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,0])));
 const end=pngChunk("IEND"),palette=pngChunk("PLTE",Buffer.from([255,0,0]));
 const duplicate=Buffer.concat([signature,pngChunk("IHDR",header),palette,palette,idat,end]);
 assert.throws(()=>decodePng(duplicate),/PLTE duplicado/);
 const lateTransparency=Buffer.concat([signature,pngChunk("IHDR",header),palette,idat,pngChunk("tRNS",Buffer.from([0])),end]);
 assert.throws(()=>decodePng(lateTransparency),/tRNS debe preceder/);
 const emptyTransparency=Buffer.concat([signature,pngChunk("IHDR",header),palette,pngChunk("tRNS",Buffer.alloc(0)),idat,end]);
 assert.throws(()=>decodePng(emptyTransparency),/tRNS no válido/);
 const lowDepth=Buffer.from(header);lowDepth[8]=1;
 const oversizedPalette=Buffer.concat([signature,pngChunk("IHDR",lowDepth),pngChunk("PLTE",Buffer.alloc(768,1)),idat,end]);
 assert.throws(()=>decodePng(oversizedPalette),/PLTE excede la profundidad/);
 const gray=Buffer.from(header);gray[9]=0;
 const forbiddenPalette=Buffer.concat([signature,pngChunk("IHDR",gray),palette,idat,end]);
 assert.throws(()=>decodePng(forbiddenPalette),/PLTE no está permitido/);
 const badReserved=Buffer.concat([signature,pngChunk("IHDR",header),pngChunk("abca"),palette,idat,end]);
 assert.throws(()=>decodePng(badReserved),/bit reservado/);
});
test("PNG: rechaza profundidades incompatibles y paletas indexadas ausentes",()=>{
 const badDepth=tinyPng({depth:4,colorType:2});
 assert.throws(()=>decodePng(badDepth),/profundidad/);
 const indexed=tinyPng({colorType:3,raw:Buffer.from([0,0])});
 assert.throws(()=>decodePng(indexed),/paleta.*PLTE/);
});

test("public JavaScript API exports the documented entry points",()=>{for(const value of[PdfDocument,buildSrgbProfile,FontCatalog,convertDocx,appendDocx,readDocx,renderDocx])assert.equal(typeof value,"function");});
test("PDF report profile and font catalog are isolated from options mutation",()=>{
 const originalCatalog={font:()=>null,fallbackFor:()=>[]};
 const options={profile:"pdf",fontCatalog:originalCatalog};
 const doc=new PdfDocument(options);
 options.profile="pdfa-2b";
 options.fontCatalog={font:()=>{throw new Error("replacement catalog reached");},fallbackFor:()=>[]};
 assert.equal(doc.report().profile,"pdf","preflight must report the profile actually captured by the document");
 assert.throws(()=>doc.text([{text:"catalog snapshot",family:"Arial"}],0,0),error=>!String(error).includes("replacement catalog reached"),
  "replacing the caller's catalog must not replace the catalog used by an existing document");
});

test("PDF metadata date is isolated from caller Date mutation",()=>{
 const supplied=new Date("2026-01-02T03:04:05Z");
 const doc=new PdfDocument({profile:"pdfa-2b",title:"Date snapshot",date:supplied});
 supplied.setUTCFullYear(2035);
 const pdf=doc.toBuffer().toString("latin1");
 assert.match(pdf,/\/CreationDate \(D:20260102030405\+00'00'\)/);
 assert.match(pdf,/<xmp:CreateDate>2026-01-02T03:04:05Z<\/xmp:CreateDate>/);
});

test("PDF: compression option is snapshotted when the document is created",()=>{
 const options={profile:"pdf",compress:false};
 const doc=new PdfDocument(options);
 doc.rect(10,20,30,40,{fill:"#ff0000"});
 options.compress=true;
 const pdf=doc.toBuffer().toString("latin1");
 const contentRef=/\/Contents\s+(\d+)\s+0\s+R/.exec(pdf);
 assert.ok(contentRef,"page content reference must exist");
 const object=new RegExp("\\n"+contentRef[1]+" 0 obj\\n([\\s\\S]*?)\\nendobj").exec(pdf);
 assert.ok(object,"page content object must exist");
 assert.doesNotMatch(object[1],/\/Filter\s*\/FlateDecode/,
  "mutating caller options must not enable compression after construction");
 assert.ok(object[1].includes("stream\nq\n"),
  "uncompressed page content must be written as a plain stream");
});

test("PDF metadata rejects non-string values at construction",()=>{
 for(const field of ["title","author","subject","keywords","creator","lang"]){
  assert.throws(
   ()=>new PdfDocument({[field]:42}),
   new RegExp(field+" debe ser texto"),
   field+" must be rejected before a document is created",
  );
 }
 // Empty descriptive metadata remains legal. PDF/X validates its output
 // condition fields separately, including its non-empty requirements.
 assert.doesNotThrow(()=>new PdfDocument({title:"",author:"",subject:"",keywords:"",creator:"",lang:""}));
});

test("PDF/A XMP metadata uses the immutable document snapshot",()=>{
 const options={
  profile:"pdfa-2b",title:"Original XMP title",author:"Original XMP author",
  subject:"Original XMP subject",keywords:"original,xmp,keywords",
  creator:"Original XMP creator",lang:"es-ES",compress:false,
 };
 const doc=new PdfDocument(options);
 options.title="Mutated XMP title";
 options.author="Mutated XMP author";
 options.subject="Mutated XMP subject";
 options.keywords="mutated,xmp,keywords";
 options.creator="Mutated XMP creator";
 options.lang="xx-INVALID";
 const pdf=doc.toBuffer().toString("latin1");
 assert.ok(pdf.includes("<dc:title><rdf:Alt><rdf:li xml:lang=\"x-default\">Original XMP title</rdf:li>"));
 assert.ok(pdf.includes("<dc:creator><rdf:Seq><rdf:li>Original XMP author</rdf:li>"));
 assert.ok(pdf.includes("<dc:description><rdf:Alt><rdf:li xml:lang=\"x-default\">Original XMP subject</rdf:li>"));
 assert.ok(pdf.includes("<pdf:Keywords>original,xmp,keywords</pdf:Keywords>"));
 assert.ok(pdf.includes("<xmp:CreatorTool>Original XMP creator</xmp:CreatorTool>"));
 assert.ok(pdf.includes("<dc:language><rdf:Bag><rdf:li>es-ES</rdf:li></rdf:Bag></dc:language>"));
 assert.ok(pdf.includes("/Lang (es-ES)"));
 assert.doesNotMatch(pdf,/Mutated XMP|mutated,xmp,keywords|xx-INVALID/);
});

test("PDF/A and PDF/X XMP language matches the catalog language",()=>{
 const profiles=["pdfa-1b","pdfa-2b","pdfa-3b","pdfx-1a","pdfx-3","pdfx-4"];
 for(const profile of profiles){
  const options={profile,lang:"pt-BR",compress:false};
  if(profile.startsWith("pdfx-")) options.iccCmyk=buildMinimalPdfxOutputProfile(2);
  const pdf=new PdfDocument(options).toBuffer().toString("latin1");
  assert.ok(pdf.includes("<dc:language><rdf:Bag><rdf:li>pt-BR</rdf:li></rdf:Bag></dc:language>"),profile+" XMP must declare the configured document language");
  assert.ok(pdf.includes("/Lang (pt-BR)"),profile+" catalog language must match XMP");
 }
 const fallback=new PdfDocument({profile:"pdfa-2b",compress:false}).toBuffer().toString("latin1");
 assert.ok(fallback.includes("<dc:language><rdf:Bag><rdf:li>en-US</rdf:li></rdf:Bag></dc:language>"));
 assert.ok(fallback.includes("/Lang (en-US)"));
});

test("PDF metadata is snapshotted when the document is created",()=>{
 const options={
  profile:"pdf",title:"Original title",author:"Original author",
  subject:"Original subject",keywords:"original,keywords",
  creator:"Original creator",lang:"es-ES",compress:false,
 };
 const doc=new PdfDocument(options);
 options.title="Mutated title";
 options.author="Mutated author";
 options.subject="Mutated subject";
 options.keywords="mutated,keywords";
 options.creator="Mutated creator";
 options.lang="xx-INVALID";
 const pdf=doc.toBuffer().toString("latin1");
 assert.match(pdf,/\/Title\s+\(Original title\)/);
 assert.match(pdf,/\/Author\s+\(Original author\)/);
 assert.match(pdf,/\/Subject\s+\(Original subject\)/);
 assert.match(pdf,/\/Keywords\s+\(original,keywords\)/);
 assert.match(pdf,/\/Creator\s+\(Original creator\)/);
 assert.match(pdf,/\/Lang\s+\(es-ES\)/);
 assert.doesNotMatch(pdf,/Mutated (?:title|author|subject|creator)|xx-INVALID|mutated,keywords/);
});

test("generates a structurally complete minimal PDF without requiring a font",()=>{const doc=new PdfDocument({title:"MiConversorPDF smoke test",date:new Date("2026-01-02T03:04:05Z")});const report=doc.report();assert.equal(report.pages,1);assert.equal(report.profile,"pdf");const bytes=doc.toBuffer();const pdf=bytes.toString("latin1");assert.ok(pdf.startsWith("%PDF-1.7"));assert.match(pdf,/xref\n/);assert.match(pdf,/trailer\n/);assert.ok(pdf.trimEnd().endsWith("%%EOF"));assert.ok(bytes.length>200);assert.throws(()=>doc.toBuffer(),/ya fue generado/);});
test("rejects unknown output profiles instead of silently falling back",()=>{assert.throws(()=>new PdfDocument({profile:"not-a-profile"}),/Perfil desconocido/);});
test("PDF/X: refuses an output-condition label without an embedded destination ICC profile",()=>{
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  assert.throws(()=>new PdfDocument({profile}),/PDF\/X necesita un perfil ICC CMYK/);
  assert.throws(()=>new PdfDocument({profile,outputConditionIdentifier:"FOGRA39"}),/PDF\/X necesita un perfil ICC CMYK/);
 }
});
test("PDF/X: validates an explicitly supplied OutputCondition before serialization",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  for(const outputCondition of [null, 42, "", "   ", false]){
   assert.throws(
    ()=>new PdfDocument({profile,iccCmyk:profileBytes,outputConditionIdentifier:"Test condition",outputCondition}),
    /OutputCondition de texto no vacío/,
    profile+" must reject a malformed OutputCondition during construction");
  }
  assert.doesNotThrow(
   ()=>new PdfDocument({profile,iccCmyk:profileBytes,outputConditionIdentifier:"Test condition",outputCondition:"FOGRA39 coated stock"}),
   profile+" must accept a descriptive OutputCondition");
  assert.doesNotThrow(
   ()=>new PdfDocument({profile,iccCmyk:profileBytes,outputConditionIdentifier:"Test condition"}),
   profile+" may omit the optional OutputCondition");
 }
});
test("PDF/X: rejects truncated or unsigned ICC output profiles for all variants",()=>{
 const invalid=Buffer.alloc(160);
 invalid.writeUInt32BE(160,0);
 invalid.write("prtr",12,"latin1");
 invalid.write("CMYK",16,"latin1");
 invalid.write("Lab ",20,"latin1");
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  assert.throws(()=>new PdfDocument({profile,iccCmyk:invalid}),/cabecera ICC válida/);
 }
});
test("PDF/X: rejects monitor-class ICC profiles as output intents before parsing color transforms",()=>{
 const monitor=Buffer.from(buildSrgbProfile());
 monitor.write("CMYK",16,"latin1");
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  assert.throws(()=>new PdfDocument({profile,iccCmyk:monitor}),/clase Output \(prtr\)/);
 }
});
test("PDF/X: XMP and Info identify each supported revision consistently",()=>{
 const cases=[
  ["pdfx-1a","PDF/X-1a:2003","pdfx","http://ns.adobe.com/pdfx/1.3/"],
  ["pdfx-3","PDF/X-3:2003","pdfx","http://ns.adobe.com/pdfx/1.3/"],
  ["pdfx-4","PDF/X-4","pdfxid","http://www.npes.org/pdfx/ns/id/"],
 ];
 for(const [profile,version,prefix,namespace] of cases){
  const pdf=new PdfDocument({
   profile,iccCmyk:buildMinimalPdfxOutputProfile(2),
   outputConditionIdentifier:"XMP revision test",compress:false,
  }).toBuffer().toString("latin1");
  assert.ok(pdf.includes(`xmlns:${prefix}="${namespace}"`),profile+" must declare its revision-specific XMP namespace");
  assert.ok(pdf.includes(`<${prefix}:GTS_PDFXVersion>${version}</${prefix}:GTS_PDFXVersion>`),
   profile+" XMP must identify its exact supported revision");
  assert.ok(pdf.includes(`/GTS_PDFXVersion (${version})`),
   profile+" Info dictionary and XMP must agree on the PDF/X revision");
  const other=prefix==="pdfx"?"pdfxid":"pdfx";
  assert.doesNotMatch(pdf,new RegExp(`xmlns:${other}=`),
   profile+" must not emit the other revision family's XMP namespace");
 }
});

test("PDF/X: output-condition metadata uses the validated constructor snapshot",()=>{
 const options={
  profile:"pdfx-4",iccCmyk:buildMinimalPdfxOutputProfile(2),
  outputConditionIdentifier:"Validated print condition",
  outputCondition:"FOGRA39 coated stock",
 };
 const doc=new PdfDocument(options);
 options.outputConditionIdentifier="";
 options.outputCondition=42;
 doc.rect(10,10,20,20,{fill:"#808080"});
 const pdf=doc.toBuffer().toString("latin1");
 assert.match(pdf,/\/OutputConditionIdentifier\s+\(Validated print condition\)/);
 assert.match(pdf,/\/OutputCondition\s+\(FOGRA39 coated stock\)/);
});

test("PDF/X snapshots ICC OutputIntent bytes before caller mutation",()=>{
 const profile=buildMinimalPdfxOutputProfile(2);
 const expected=Buffer.from(profile);
 const doc=new PdfDocument({profile:"pdfx-4",iccCmyk:profile,outputConditionIdentifier:"Snapshot test",compress:false});
 profile.fill(0);
 doc.rect(10,10,20,20,{fill:"#808080"});
 const pdf=doc.toBuffer();
 const latin=pdf.toString("latin1");
 const intentAt=latin.indexOf("/N 4 /Alternate /DeviceCMYK /Filter /FlateDecode /Length ");
 assert.notEqual(intentAt,-1,"the PDF/X OutputIntent ICC stream must be present and compressed");
 const streamLength=Number(/\/Length (\d+)/.exec(latin.slice(intentAt))?.[1]);
 const streamToken=Buffer.from("stream\n","latin1");
 const streamStart=pdf.indexOf(streamToken,intentAt)+streamToken.length;
 const embedded=inflateSync(pdf.subarray(streamStart,streamStart+streamLength));
 assert.deepEqual(embedded,expected,"the embedded OutputIntent must use the validated ICC snapshot, not the caller's mutated buffer");
});

test("PDF/X CMYK vector conversion uses its embedded OutputIntent profile for X-1a, X-3 and X-4",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  const doc=new PdfDocument({
   profile,iccCmyk:profileBytes,outputConditionIdentifier:"Test CMYK condition",
   title:"ICC managed vector fixture",author:"MiConversorPDF tests",creator:"MiConversorPDF tests",
  });
  doc.rect(10,10,40,30,{fill:"#ff0000"});
  const report=doc.report();
  assert.ok(!report.warnings.some(w=>w.includes("conversión RGB→CMYK aproximada")),
   profile+" vector colors must be transformed with the declared ICC OutputIntent");
  assert.match(doc.toBuffer().toString("latin1"),/\/DestOutputProfile\s+\d+\s+\d+\s+R/);
 }
});

test("ICC runtime profiles are snapshotted when the document is created",()=>{
 const cmyk=buildMinimalPdfxOutputProfile(2);
 const rgb=buildSrgbProfile();
 const doc=new PdfDocument({profile:"cmyk",colorManagement:{cmykProfile:cmyk,rgbProfile:rgb},compress:false});
 cmyk.fill(0);
 rgb.fill(0);
 doc.rect(10,10,40,30,{fill:"#ff0000"});
 const report=doc.report();
 assert.ok(!report.warnings.some(w=>w.includes("conversión RGB→CMYK aproximada")),
  "mutating caller ICC buffers must not invalidate the already parsed color transforms");
 assert.ok(doc.toBuffer().length>100,"document must serialize using the snapshotted ICC profiles");
});

test("ICC runtime options reject null, arrays and non-Buffer profiles",()=>{
 assert.throws(()=>new PdfDocument({overprintBlackText:"false"}),/overprintBlackText debe ser booleano/);
 assert.throws(()=>new PdfDocument({overprintBlackText:null}),/overprintBlackText debe ser booleano/);
 assert.doesNotThrow(()=>new PdfDocument({overprintBlackText:false}));
 assert.doesNotThrow(()=>new PdfDocument({overprintBlackText:true}));
 assert.throws(()=>new PdfDocument({colorManagement:null}),/colorManagement debe ser booleano u objeto/);
 assert.throws(()=>new PdfDocument({colorManagement:[]}),/colorManagement debe ser booleano u objeto/);
 assert.throws(()=>new PdfDocument({colorManagement:"enabled"}),/colorManagement debe ser booleano u objeto/);
 assert.throws(()=>new PdfDocument({colorManagement:{rgbProfile:"not-a-buffer"}}),/rgbProfile debe ser un Buffer ICC/);
 assert.throws(()=>new PdfDocument({colorManagement:{cmykProfile:"not-a-buffer"}}),/cmykProfile debe ser un Buffer ICC/);
});

test("ICC document options validate intents and RGB profiles without a CMYK destination",()=>{
 assert.throws(()=>new PdfDocument({profile:"cmyk",colorManagement:{intent:"invalid"}}),
  /colorManagement.intent debe ser perceptual, relative, saturation o absolute/);
 assert.throws(()=>new PdfDocument({profile:"cmyk",colorManagement:{blackPointCompensation:"yes"}}),
  /blackPointCompensation debe ser booleano/);
 assert.throws(()=>new PdfDocument({profile:"cmyk",colorManagement:{intent:"absolute",blackPointCompensation:true}}),
  /intención ICC absoluta no admite/);
 const wrongSpace=Buffer.from(buildSrgbProfile());
 wrongSpace.write("GRAY",16,"latin1");
 assert.throws(()=>new PdfDocument({profile:"cmyk",colorManagement:{rgbProfile:wrongSpace}}),
  /perfil ICC RGB de origen debe ser RGB/);
 assert.doesNotThrow(()=>new PdfDocument({profile:"cmyk",colorManagement:{rgbProfile:buildSrgbProfile(),intent:"absolute",blackPointCompensation:false}}));
});

test("PDF/A: custom RGB output profile is embedded and used for RGB content",()=>{
 const custom=buildLinearRedOutputProfile();
 for(const profile of ["pdfa-1b","pdfa-2b","pdfa-3b"]){
  const doc=new PdfDocument({profile,colorManagement:{rgbProfile:custom},compress:false});
  doc.rect(10,10,30,20,{fill:"#808080"});
  const pdf=doc.toBuffer(), latin=pdf.toString("latin1");
  const intentAt=latin.indexOf("/N 3 /Alternate /DeviceRGB");
  assert.notEqual(intentAt,-1,profile+" must contain an RGB OutputIntent profile");
  const dictStart=latin.lastIndexOf("<<",intentAt);
  const streamStart=latin.indexOf("stream\n",intentAt)+"stream\n".length;
  const streamLength=Number(/\/Length (\d+)/.exec(latin.slice(dictStart,streamStart))?.[1]);
  assert.ok(Number.isSafeInteger(streamLength)&&streamLength>0,profile+" OutputIntent stream must have a valid length");
  const encoded=pdf.subarray(streamStart,streamStart+streamLength);
  const embedded=latin.slice(dictStart,streamStart).includes("/FlateDecode")?inflateSync(encoded):encoded;
  assert.deepEqual(embedded,custom,profile+" OutputIntent must embed the selected RGB output profile");
  const operator=/([0-9.]+) ([0-9.]+) ([0-9.]+) rg/.exec(latin);
  assert.ok(operator,profile+" must paint the RGB vector fixture");
  const channels=operator.slice(1).map(Number);
  assert.ok(channels[0]<channels[1]-0.15,profile+" RGB vector values must be transformed from sRGB into the custom linear-red output profile");
  assert.ok(Math.abs(channels[1]-128/255)<0.01&&Math.abs(channels[2]-128/255)<0.01,
   profile+" unaffected green/blue channels must retain the sRGB-neutral values");
  const imageDoc=new PdfDocument({profile,colorManagement:{rgbProfile:custom},compress:false});
  imageDoc.image(tinyPng({raw:Buffer.from([0,128,128,128])}),{x:10,y:10,width:20,height:20});
  assert.equal(imageDoc.report().images[0].converted,true,
   profile+" untagged RGB PNGs must be converted from assumed sRGB into a custom RGB output condition");
  const imageBytes=findPdfImageStream(imageDoc.toBuffer(),"/ColorSpace /DeviceRGB");
  assert.equal(imageBytes.length,3);
  assert.ok(imageBytes[0]<imageBytes[1]-35,
   profile+" untagged RGB image red channel must be transformed into the custom linear-red output profile");
  assert.ok(Math.abs(imageBytes[1]-128)<2&&Math.abs(imageBytes[2]-128)<2,
   profile+" unaffected PNG green/blue channels must remain unchanged");
 }
});

test("PDF/A: CMYK spot alternates pass through their ICC source profile before the RGB output profile",()=>{
 const sourceCmyk=buildMinimalPdfxOutputProfile(2);
 const outputRgb=buildLinearRedOutputProfile();
 const alternate={c:0,m:100,y:100,k:0};
 const expected=new ColorTransform(
  IccProfile.parse(sourceCmyk),IccProfile.parse(outputRgb),
  {intent:"relative",blackPointCompensation:true},
 ).convertColor([0,1,1,0]).map(value=>Math.round(value*1000)/1000);
 const doc=new PdfDocument({
  profile:"pdfa-2b",
  colorManagement:{cmykProfile:sourceCmyk,rgbProfile:outputRgb},
  compress:false,
 });
 doc.rect(10,10,40,30,{fill:spotColor("Profiled CMYK Spot",alternate,1)});
 const latin=doc.toBuffer().toString("latin1");
 const marker="/Separation /Profiled#20CMYK#20Spot /DeviceRGB";
 const at=latin.indexOf(marker);
 assert.notEqual(at,-1,"PDF/A Separation must declare its alternate in RGB");
 const fnAt=latin.indexOf("/FunctionType 2 /Domain [0 1]");
 assert.notEqual(fnAt,-1,"Separation tint transform must be present");
 const c1=/\/C1 \[([^\]]+)\]/.exec(latin.slice(fnAt,fnAt+500));
 assert.ok(c1,"Separation tint transform must expose its RGB endpoint");
 const actual=c1[1].trim().split(/\s+/).map(Number);
 assert.equal(actual.length,3);
 for(let i=0;i<3;i++) assert.ok(Math.abs(actual[i]-expected[i])<0.000001,
  "CMYK alternate channel "+i+" must equal the CMYK-source→custom-RGB ICC transform");
});

test("DeviceN: preview alternate matches the multiplicative PDF tint transform",()=>{
 const color=deviceNColor(
  ["Process blend ink A","Process blend ink B"],
  [
   {c:50,m:20,y:0,k:40},
   {c:40,m:60,y:80,k:10},
  ],
  [0.5,0.4],
 );
 const actual=toCmyk(color);
 const expected=[0.37,0.316,0.32,0.232];
 for(let channel=0;channel<4;channel++){
  assert.ok(Math.abs(actual[channel]-expected[channel])<1e-12,
   "DeviceN alternate channel "+channel+" must use 1 - product(1 - tint × process coverage)");
 }
 assert.deepEqual(toCmyk(deviceNColor(
  ["Zero tint A","Zero tint B"],
  [{c:100,m:100,y:100,k:100},{c:100,m:100,y:100,k:100}],
  [0,0],
 )),[0,0,0,0],"zero tint must preserve the unprinted substrate");
 assert.deepEqual(toCmyk(deviceNColor(
  ["Full ink A","Full ink B"],
  [{c:100,m:100,y:100,k:100},{c:100,m:100,y:100,k:100}],
  [1,1],
 )),[1,1,1,1],"full overlapping process inks must reach full coverage without exceeding the normalized range");
});

test("DeviceN: rejects forged malformed values before calculating preview CMYK",()=>{
 const forged=[
  {kind:"deviceN",names:["Ink A","Ink B"],alternates:[{c:50,m:0,y:0,k:0},{c:0,m:50,y:0,k:0}],tints:[NaN,0.5]},
  {kind:"deviceN",names:["Ink A","Ink B"],alternates:[{c:50,m:0,y:0,k:0}],tints:[0.5,0.5]},
  {kind:"deviceN",names:["Ink A","Ink A"],alternates:[{c:50,m:0,y:0,k:0},{c:0,m:50,y:0,k:0}],tints:[0.5,0.5]},
  {kind:"deviceN",names:["Ink A","Ink B"],alternates:[{c:50,m:0,y:0,k:0},{c:0,m:50,y:0,k:0}],tints:[0.5]},
 ];
 for(const value of forged){
  assert.throws(()=>toCmyk(value),/DeviceN|tint|CMYK alternativo/,
   "hand-built DeviceN objects must receive the same validation as factory-created values");
 }
});
 
test("PDF/A: DeviceN CMYK alternates serialize the ICC-transformed colorant endpoints",()=>{
 const sourceCmyk=buildMinimalPdfxOutputProfile(2);
 const outputRgb=buildLinearRedOutputProfile();
 const alternates=[
  {c:0,m:100,y:100,k:0},
  {c:100,m:0,y:0,k:0},
 ];
 const transform=new ColorTransform(
  IccProfile.parse(sourceCmyk),IccProfile.parse(outputRgb),
  {intent:"relative",blackPointCompensation:true},
 );
 const expected=alternates.map(color=>
  transform.convertColor([color.c/100,color.m/100,color.y/100,color.k/100])
   .map(value=>Math.round(value*1000)/1000)
 );
 const doc=new PdfDocument({
  profile:"pdfa-2b",
  colorManagement:{cmykProfile:sourceCmyk,rgbProfile:outputRgb},
  compress:false,
 });
 doc.rect(10,10,40,30,{fill:deviceNColor(
  ["DeviceN Ink Cyan","DeviceN Ink Magenta"],
  alternates,
  [0.35,0.6],
 )});
 const latin=doc.toBuffer().toString("latin1");
 assert.ok(latin.includes("/DeviceN [/DeviceN#20Ink#20Cyan /DeviceN#20Ink#20Magenta] /DeviceRGB"),
  "DeviceN must use the PDF/A RGB output condition");
 for(let ink=0;ink<2;ink++){
  const encoded=ink===0?"DeviceN#20Ink#20Cyan":"DeviceN#20Ink#20Magenta";
  assert.ok(latin.includes("/Separation /"+encoded+" /DeviceRGB"),
   "each DeviceN colorant must expose an RGB Separation alternate");
 }
 const tintFunctions=[...latin.matchAll(/\/FunctionType 2 \/Domain \[0 1\] \/C0 \[[^\]]+\] \/C1 \[([^\]]+)\]/g)];
 assert.equal(tintFunctions.length,2,"each DeviceN colorant must have its own tint transform");
 for(let ink=0;ink<2;ink++){
  const actual=tintFunctions[ink][1].trim().split(/\s+/).map(Number);
  assert.equal(actual.length,3);
  for(let channel=0;channel<3;channel++){
   assert.equal(actual[channel],expected[ink][channel],
    "DeviceN colorant "+ink+" channel "+channel+" must match CMYK-source→custom-RGB ICC conversion");
  }
 }
 const functionAt=latin.indexOf("/FunctionType 4 /Domain [0 1 0 1] /Range [0 1 0 1 0 1]");
 assert.notEqual(functionAt,-1,"DeviceN tint transform must have two inputs and three RGB outputs");
 const streamAt=latin.indexOf("stream\n",functionAt);
 const streamEnd=latin.indexOf("\nendstream",streamAt);
 assert.ok(streamAt>functionAt&&streamEnd>streamAt,"DeviceN tint transform stream must be serialized");
 const program=latin.slice(streamAt+7,streamEnd);
 for(let channel=0;channel<3;channel++){
  for(let ink=0;ink<2;ink++){
   const coefficient=String(1 - expected[ink][channel]);
   assert.ok(program.includes(coefficient+" mul"),
    "DeviceN FunctionType 4 must use ICC-converted coefficient for ink "+ink+", channel "+channel);
  }
 }
});
 
test("CMYK image TAC ignores fully transparent pixels while retaining visible pixel coverage",()=>{
 const hiddenBlack=tinyPng({width:2,height:1,colorType:6,
  raw:Buffer.from([0,0,0,0,0,255,255,255,255])});
 const visibleOnly=tinyPng({width:1,height:1,colorType:6,
  raw:Buffer.from([0,255,255,255,255])});
 const options={profile:"cmyk",iccCmyk:buildMinimalPdfxOutputProfile(2)};
 const withHidden=new PdfDocument(options);withHidden.image(hiddenBlack,{width:72,height:36});
 const onlyVisible=new PdfDocument(options);onlyVisible.image(visibleOnly,{width:72,height:36});
 assert.equal(withHidden.report().images[0].tac,onlyVisible.report().images[0].tac,
  "a fully transparent black source pixel must not raise the image TAC above its visible pixels");
 assert.equal(withHidden.report().images[0].hasAlpha,true);
 const allHidden=tinyPng({width:1,height:1,colorType:6,
  raw:Buffer.from([0,0,0,0,0])});
 const invisible=new PdfDocument(options);invisible.image(allHidden,{width:72,height:72});
 assert.equal(invisible.report().images[0].tac,0,
  "an entirely transparent raster has no visible ink coverage");
});

test("PDF/A preflight warns when CMYK vector and spot alternates lack a source ICC profile",()=>{
 const unprofiled=new PdfDocument({profile:"pdfa-2b",compress:false});
 unprofiled.rect(10,10,20,20,{fill:{c:0,m:100,y:100,k:0}});
 unprofiled.rect(35,10,20,20,{fill:spotColor("Unprofiled Spot",{c:0,m:100,y:100,k:0},0.8)});
 unprofiled.rect(60,10,20,20,{fill:deviceNColor(
  ["Unprofiled Ink A","Unprofiled Ink B"],
  [{c:0,m:100,y:100,k:0},{c:100,m:0,y:0,k:0}],
  [0.5,0.25],
 )});
 const report=unprofiled.report();
 assert.ok(report.warnings.some(w=>w.includes("CMYK→RGB aproximada")&&w.includes("colorManagement.cmykProfile")),
  "PDF/A preflight must disclose unprofiled CMYK process, Separation and DeviceN alternate conversions");
 const sourceCmyk=buildMinimalPdfxOutputProfile(2);
 const profiled=new PdfDocument({
  profile:"pdfa-2b",
  colorManagement:{cmykProfile:sourceCmyk},
  compress:false,
 });
 profiled.rect(10,10,20,20,{fill:{c:0,m:100,y:100,k:0}});
 profiled.rect(35,10,20,20,{fill:spotColor("Profiled Spot",{c:0,m:100,y:100,k:0},0.8)});
 profiled.rect(60,10,20,20,{fill:deviceNColor(
  ["Profiled Ink A","Profiled Ink B"],
  [{c:0,m:100,y:100,k:0},{c:100,m:0,y:0,k:0}],
  [0.5,0.25],
 )});
 assert.ok(!profiled.report().warnings.some(w=>w.includes("CMYK→RGB aproximada")),
  "a valid CMYK source profile must suppress the unmanaged conversion warning");
});
 
test("PDF/A: ICC-based Separation alternates retain continuous RGB precision",()=>{
 const sourceCmyk=buildMinimalPdfxOutputProfile(2);
 const clutOffset=iccTagOffset(sourceCmyk,"A2B0")+48+4*256;
 // Non-uniform 4D CLUT nodes force interpolation to produce fractional RGB
 // values that cannot be represented exactly by an 8-bit intermediate.
 for(let node=0;node<16;node++){
  sourceCmyk[clutOffset+node*3]=node*17;
  sourceCmyk[clutOffset+node*3+1]=255-node*11;
  sourceCmyk[clutOffset+node*3+2]=(node*37+19)&255;
 }
 const alternate={c:33,m:67,y:12,k:24};
 const expected=new ColorTransform(
  IccProfile.parse(sourceCmyk),IccProfile.parse(buildSrgbProfile()),
 ).convertColor([alternate.c/100,alternate.m/100,alternate.y/100,alternate.k/100])
  .map(value=>Number(Math.min(1,Math.max(0,value)).toFixed(3)));
 assert.ok(expected.some(value=>Math.abs(value*255-Math.round(value*255))>0.05),
  "fixture must produce at least one RGB component that would change after 8-bit quantization");
 const doc=new PdfDocument({
  profile:"pdfa-2b",colorManagement:{cmykProfile:sourceCmyk},compress:false,
 });
 doc.rect(10,10,30,20,{fill:spotColor("Precision Spot",alternate,0.7)});
 const pdf=doc.toBuffer().toString("latin1");
 const functionMatch=pdf.match(/\/FunctionType 2 \/Domain \[0 1\] \/C0 \[1 1 1\] \/C1 \[([^\]]+)\] \/N 1/);
 assert.ok(functionMatch,"PDF/A Separation must contain its RGB tint transform");
 const emitted=functionMatch[1].trim().split(/\s+/).map(Number);
 assert.deepEqual(emitted,expected,
  "the PDF tint function must serialize ICC RGB values directly, without an intermediate 8-bit round trip");
});

test("PDF/A: Separation and DeviceN alternates use the RGB output condition",()=>{
 for(const profile of ["pdfa-1b","pdfa-2b","pdfa-3b"]){
  const doc=new PdfDocument({profile,compress:false});
  doc.rect(10,10,30,20,{fill:spotColor("PDF-A Spot",{c:0,m:100,y:100,k:0},0.75)});
  doc.rect(45,10,30,20,{fill:deviceNColor(
   ["PDF-A Ink A","PDF-A Ink B"],
   [{c:0,m:100,y:100,k:0},{c:100,m:0,y:0,k:0}],
   [0.5,0.25],
  )});
  const pdf=doc.toBuffer().toString("latin1");
  assert.ok(pdf.includes("/Separation /PDF-A#20Spot /DeviceRGB"),profile+" Separation alternate must be RGB");
  assert.ok(pdf.includes("/DeviceN [/PDF-A#20Ink#20A /PDF-A#20Ink#20B] /DeviceRGB"),profile+" DeviceN alternate must be RGB");
  assert.ok(pdf.includes("/FunctionType 2 /Domain [0 1] /C0 [1 1 1]"),profile+" Separation tint function must have three RGB components");
  assert.ok(pdf.includes("/FunctionType 4 /Domain [0 1 0 1] /Range [0 1 0 1 0 1]"),profile+" DeviceN tint function must return three RGB components");
  const functionMatch=pdf.match(/\/FunctionType 4[\s\S]*?stream\r?\n([\s\S]*?)\r?\nendstream/);
  assert.ok(functionMatch,profile+" DeviceN must contain an executable tint transform");
  const evaluate=(program,tints)=>{
   const stack=[...tints];
   const tokens=program.replace(/[{}]/g," ").trim().split(/\s+/);
   for(const token of tokens){
    if(/^-?(?:\d+\.?\d*|\.\d+)$/.test(token))stack.push(Number(token));
    else if(token==="copy"){const count=stack.pop();stack.push(...stack.slice(-count));}
    else if(token==="mul"||token==="sub"){const right=stack.pop(),left=stack.pop();stack.push(token==="mul"?left*right:left-right);}
    else if(token==="exch"){const right=stack.pop(),left=stack.pop();stack.push(right,left);}
    else if(token==="roll"){
     const shift=stack.pop(),count=stack.pop(),start=stack.length-count;
     const part=stack.splice(start,count),amount=((shift%count)+count)%count;
     stack.push(...part.slice(amount),...part.slice(0,amount));
    }else if(token==="pop")stack.pop();
    else throw new Error("Unsupported calculator token: "+token);
   }
   return stack;
  };
  const program=functionMatch[1].trim();
  assert.deepEqual(evaluate(program,[0,0]),[1,1,1],
   profile+" zero DeviceN tints must preserve paper white");
  assert.deepEqual(evaluate(program,[1,0]),[1,0,0],
   profile+" a fully applied first ink must match its RGB alternate");
  assert.deepEqual(evaluate(program,[0,1]),[0,1,1],
   profile+" a fully applied second ink must match its RGB alternate");
  const mixed=evaluate(program,[0.5,0.25]);
  assert.equal(mixed.length,3,profile+" DeviceN must return exactly three components");
  assert.ok(mixed.every(value=>Number.isFinite(value)&&value>=0&&value<=1),
   profile+" mixed DeviceN components must remain finite and inside the declared range");
  assert.ok(!pdf.includes("/Separation /PDF-A#20Spot /DeviceCMYK"),
   profile+" must not put DeviceCMYK behind the sRGB PDF/A OutputIntent");
  assert.ok(!pdf.includes("] /DeviceCMYK"),
   profile+" DeviceN alternate must match the RGB PDF/A output condition");
 }
});
test("CMYK strict mode requires ICC and refuses approximate RGB conversion",()=>{
 assert.throws(()=>new PdfDocument({profile:"cmyk",requireIccColorManagement:"yes"}),/requireIccColorManagement debe ser booleano/);
 assert.throws(()=>new PdfDocument({profile:"pdf",requireIccColorManagement:true}),/solo está disponible para perfiles de salida CMYK/);
 assert.throws(
  ()=>new PdfDocument({profile:"cmyk",requireIccColorManagement:true}),
  /gestión ICC estricta requiere un perfil ICC CMYK de destino/,
 );
 assert.throws(
  ()=>new PdfDocument({profile:"cmyk",iccCmyk:buildMinimalPdfxOutputProfile(2),requireIccColorManagement:true,colorManagement:false}),
  /no permite desactivar la gestión ICC/,
 );
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 const monitorProfile=Buffer.from(profileBytes);
 monitorProfile.write("mntr",12,"latin1");
 assert.throws(
  ()=>new PdfDocument({profile:"cmyk",iccCmyk:monitorProfile,requireIccColorManagement:true}),
  /perfil de destino de clase Output \(prtr\)/,
 );
 const doc=new PdfDocument({profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true,compress:false});
 doc.rect(10,10,40,30,{fill:"#ff0000"});
 doc.rect(55,10,20,20,{fill:spotColor("Test Ink",{c:0,m:100,y:0,k:0})});
 doc.rect(80,10,20,20,{fill:deviceNColor(["Ink A","Ink B"],[{c:0,m:100,y:0,k:0},{c:100,m:0,y:0,k:0}],[0.5,0.25])});
 const report=doc.report();
 assert.ok(!report.warnings.some(w=>w.includes("conversión RGB→CMYK aproximada")),
  "strict mode must never silently downgrade an ICC conversion");
 const pdf=doc.toBuffer().toString("latin1");
 assert.ok(pdf.includes("/ICCBased"),"strict CMYK output must embed the destination ICC in an ICCBased color space");
 assert.ok(pdf.includes("/CSICC cs"),"strict CMYK vectors must use the ICCBased destination space");
 assert.ok(!pdf.includes(" rg"),"strict CMYK output must not retain an RGB fill operator");
 assert.equal(report.colorOperators.cmyk,1,"the preflight report must count ICCBased CMYK vectors as CMYK");
 assert.equal(report.colorOperators.spot,2,"Separation and DeviceN operations must remain distinct from process CMYK");
 assert.ok(pdf.includes("/Separation /Test#20Ink /CSICC"),"spot-color alternate must use ICCBased CMYK");
 assert.ok(pdf.includes("/DeviceN [") && pdf.includes("] /CSICC"),"DeviceN alternate must use ICCBased CMYK");
 const malformedProfileImage=tinyPng({icc:Buffer.from("not an ICC profile")});
 assert.ok(pngInfo(malformedProfileImage).icc,"the malformed-profile fixture must retain its iCCP payload");
 const strictImageDoc=new PdfDocument({profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true});
 assert.throws(()=>strictImageDoc.image(malformedProfileImage,{width:20,height:20}),/perfil ICC incrustado en una imagen no es válido/);
 const mismatchedProfileImage=tinyPng({icc:profileBytes});
 assert.throws(()=>strictImageDoc.image(mismatchedProfileImage,{width:20,height:20}),/perfil declara CMYK y la imagen requiere RGB/);
 const grayProfile=buildGrayProfile();
 const grayPng=tinyPng({colorType:0,raw:Buffer.from([0,128]),icc:grayProfile});
 const grayDoc=new PdfDocument({profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true,compress:false});
 grayDoc.image(grayPng,{width:72,height:72});
 const grayReport=grayDoc.report();
 assert.equal(grayReport.images[0].colorSpace,"CMYK (ICCBased)");
 assert.equal(grayReport.images[0].converted,true);
 assert.ok(!grayReport.warnings.some(w=>w.includes("escala de grises a tinta negra K sin perfil ICC")));
 const untaggedGray=tinyPng({colorType:0,raw:Buffer.from([0,128])});
 // Strict ICC mode is a security/output invariant, not a live view of caller-owned options.
 const mutableStrictOptions={profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true};
 const snapshottedStrictDoc=new PdfDocument(mutableStrictOptions);
 mutableStrictOptions.requireIccColorManagement=false;
 assert.throws(
  ()=>snapshottedStrictDoc.image(untaggedGray,{width:20,height:20}),
  /escala de grises no contiene un perfil ICC de origen/,
  "mutating the original options object must not downgrade an existing strict document",
 );
 assert.throws(
  ()=>new PdfDocument({profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true}).image(untaggedGray,{width:20,height:20}),
  /escala de grises no contiene un perfil ICC de origen/,
 );
 const pixels=tinyPng({width:1,height:1,colorType:2,raw:Buffer.from([0,255,0,0])});
 const imageDoc=new PdfDocument({profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true,compress:false});
 imageDoc.image(pixels,{width:72,height:72});
 const imageReport=imageDoc.report();
 assert.equal(imageReport.images[0].colorSpace,"CMYK (ICCBased)");
 assert.ok(imageDoc.toBuffer().toString("latin1").includes("/ColorSpace /CSICC"),
  "strict CMYK images must reference the same ICCBased destination space");
});

test("ICC: a non-sRGB profile cannot bypass conversion by claiming an sRGB description",()=>{
 const impostor=buildSrgbProfile();
 const count=impostor.readUInt32BE(128);
 let rxyz=-1;
 for(let i=0;i<count;i++){
  const p=132+i*12;
  if(impostor.toString("latin1",p,p+4)==="rXYZ"){rxyz=impostor.readUInt32BE(p+4);break;}
 }
 assert.ok(rxyz>0,"fixture must contain an RGB matrix tag");
 impostor.writeInt32BE(Math.round(0.2*65536),rxyz+8);
 const png=tinyPng({icc:impostor});
 const doc=new PdfDocument({profile:"pdf"});
 doc.image(png,{width:20,height:20});
 assert.equal(doc.report().images[0].converted,true,
  "profile conversion must be based on ICC colorimetry, not a caller-controlled description string");
});

test("ICC: per-document transform cache is bounded and refreshes least-recently-used entries",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 const destination=IccProfile.parse(profileBytes);
 const sources=[];
 for(let i=0;i<10;i++){
  const variant=Buffer.from(profileBytes);
  // The ICC model field is descriptive header metadata; vary it to model
  // distinct embedded profiles without changing the transform's colorimetry.
  variant.writeUInt32BE(i+1,52);
  sources.push(IccProfile.parse(variant));
 }
 const doc=new PdfDocument({profile:"pdf"});
 for(const source of sources) doc.transform(source,destination);
 assert.equal(doc.tcache.size,8,"a document must retain no more than eight expensive ICC CLUT transforms");
 const before=[...doc.tcache.keys()];
 assert.equal(before.length,8);
 doc.transform(sources[2],destination);
 const refreshed=[...doc.tcache.keys()].at(-1);
 assert.equal(refreshed,before[0],"a cache hit must move its entry to most-recently-used");
 const extra=Buffer.from(profileBytes);
 extra.writeUInt32BE(99,52);
 doc.transform(IccProfile.parse(extra),destination);
 assert.equal(doc.tcache.size,8,"adding another profile must not grow the cache");
 assert.ok(doc.tcache.has(refreshed),"recently reused transforms must survive eviction");
 assert.ok(!doc.tcache.has(before[1]),"the least recently used remaining transform must be evicted first");
});

test("CMYK: untagged CMYK JPEGs disclose the output-profile assumption",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 const sof=Buffer.from([0xff,0xc0,0,20,8,0,1,0,1,4,
  1,0x11,0,2,0x11,0,3,0x11,0,4,0x11,0]);
 const sos=Buffer.from([0xff,0xda,0,14,4,1,0,2,0,3,0,4,0,0,63,0]);
 const jpeg=Buffer.concat([Buffer.from([0xff,0xd8]),sof,sos,Buffer.from([0x10,0xff,0xd9])]);
 const doc=new PdfDocument({profile:"cmyk",iccCmyk:profileBytes,compress:false});
 doc.image(jpeg,{width:72,height:72});
 const report=doc.report(), image=report.images[0];
 assert.equal(image.colorSpace,"CMYK (ICCBased)");
 assert.equal(image.converted,false,"untagged CMYK data is preserved, not colorimetrically transformed");
 assert.match(image.profile,/sin perfil ICC de origen/i);
 assert.ok(report.warnings.some(w=>w.includes("no contiene perfil ICC de origen")&&w.includes("se conservaron")),
  "preflight must disclose that untagged CMYK bytes were assumed to belong to the destination profile");
 assert.throws(
  ()=>new PdfDocument({profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true}).image(jpeg,{width:72,height:72}),
  /imagen CMYK no contiene perfil ICC de origen/,
  "strict ICC mode must reject the same untagged CMYK JPEG instead of applying the compatibility assumption",
 );
});

test("CMYK: raster image stream contains the actual RGB-to-output-ICC CMYK samples",()=>{
 const sourceProfile=buildSrgbProfile(), destinationProfile=buildMinimalPdfxOutputProfile(2);
 const sparseInput=new ColorTransform(IccProfile.parse(sourceProfile),IccProfile.parse(destinationProfile));
 assert.throws(()=>sparseInput.convertColor([1,,0]),/Color ICC: se esperaban 3 componentes finitos/);
 const expected=new ColorTransform(
  IccProfile.parse(sourceProfile),IccProfile.parse(destinationProfile),
  {intent:"relative",blackPointCompensation:true},
 ).convertColor([1,0,0]).map(value=>Math.round(value*255));
 const doc=new PdfDocument({
  profile:"cmyk",iccCmyk:destinationProfile,requireIccColorManagement:true,
  colorManagement:{rgbProfile:sourceProfile},compress:false,
 });
 doc.image(tinyPng({width:1,height:1,colorType:2,raw:Buffer.from([0,255,0,0]),icc:sourceProfile}),{width:72,height:72});
 const pdf=doc.toBuffer(), latin=pdf.toString("latin1");
 const colorSpaceAt=latin.indexOf("/ColorSpace /CSICC");
 assert.notEqual(colorSpaceAt,-1,"converted raster must use the destination ICCBased color space");
 const dictStart=latin.lastIndexOf("<<",colorSpaceAt), streamAt=latin.indexOf("stream\n",colorSpaceAt);
 assert.ok(dictStart>=0&&streamAt>colorSpaceAt,"converted image must have a PDF stream dictionary");
 const length=Number(/\/Length (\d+)/.exec(latin.slice(dictStart,streamAt))?.[1]);
 assert.ok(Number.isSafeInteger(length)&&length>0,"image stream must expose a valid byte length");
 const samples=inflateSync(pdf.subarray(streamAt+7,streamAt+7+length));
 assert.deepEqual([...samples],expected,
  "the emitted four-channel image samples must equal the ICC transform, not merely carry a CMYK profile label");
});
test("CMYK/PDF/X: neutral RGB vectors pass through the destination ICC profile",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 const expectedTransform=new ColorTransform(
  IccProfile.parse(buildSrgbProfile()),
  IccProfile.parse(profileBytes),
  {intent:"relative",blackPointCompensation:true},
 );
 const expected=expectedTransform.convertColor([128/255,128/255,128/255]);
 for(const profile of ["cmyk","pdfx-1a","pdfx-3","pdfx-4"]){
  const doc=new PdfDocument({
   profile,iccCmyk:profileBytes,
   ...(profile==="cmyk"?{requireIccColorManagement:true}:{outputConditionIdentifier:"Test neutral ICC"}),
   compress:false,
  });
  doc.rect(10,10,20,20,{fill:"#808080"});
  const pdf=doc.toBuffer().toString("latin1");
  const operator=profile==="cmyk"?/\/CSICC cs ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) scn/:/([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) k/;
  const match=pdf.match(operator);
  assert.ok(match,profile+" must emit the neutral vector in the ICC destination space");
  const actual=match.slice(1).map(Number);
  for(let i=0;i<4;i++) assert.ok(Math.abs(actual[i]-expected[i])<=0.001,profile+" channel "+i+" must match the ICC transform");
  assert.notDeepEqual(actual,[0,0,0,1-128/255],profile+" must not bypass ICC by forcing neutral RGB directly to K");
 }
});

test("CMYK: text glyph fills use the same ICC RGB-to-output transform as vector fills",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 const source=IccProfile.parse(buildSrgbProfile()), destination=IccProfile.parse(profileBytes);
 const transform=new ColorTransform(source,destination,{intent:"relative",blackPointCompensation:true});
 const expected=[transform.convertColor([1,0,0]),transform.convertColor([0,1,0])];
 const doc=new PdfDocument({
  profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true,compress:false,
  fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")},
 });
 doc.text([{text:"RED",color:"#ff0000"},{text:" GREEN",color:"#00ff00"}],10,10,{size:12});
 const pdf=doc.toBuffer().toString("latin1");
 const samples=[...pdf.matchAll(new RegExp("/CSICC cs ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) scn\\nBT","g"))];
 assert.equal(samples.length,2,"each differently colored text run must serialize a separate ICCBased CMYK fill");
 for(let run=0;run<2;run++)for(let channel=0;channel<4;channel++){
  assert.ok(Math.abs(Number(samples[run][channel+1])-expected[run][channel])<=0.001,
   "text run "+run+" channel "+channel+" must match the destination ICC transform");
 }
 assert.ok(!pdf.includes(" rg"),"strict CMYK text must not retain RGB text fill operators");
 assert.equal(doc.report().colorOperators.cmyk,2,"preflight must count both ICCBased text runs as CMYK");
});
test("CMYK: rich text backgrounds, faux-bold, underline and strike use ICC-managed color operators",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 const source=IccProfile.parse(buildSrgbProfile()), destination=IccProfile.parse(profileBytes);
 const transform=new ColorTransform(source,destination,{intent:"relative",blackPointCompensation:true});
 const expectedFill=[transform.convertColor([0,1,0]),transform.convertColor([1,0,0])];
 const expectedStroke=transform.convertColor([1,0,0]);
 const doc=new PdfDocument({
  profile:"cmyk",iccCmyk:profileBytes,requireIccColorManagement:true,compress:false,
  fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")},
 });
 doc.text([{text:"RED",font:"bold",color:"#ff0000",bg:"#00ff00",underline:true,strike:true}],10,10,{size:12});
 const pdf=doc.toBuffer().toString("latin1");
 const fills=[...pdf.matchAll(/\/CSICC cs ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) scn/g)];
 const strokes=[...pdf.matchAll(/\/CSICC CS ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) SCN/g)];
 assert.equal(fills.length,2,"the rich-text background and glyph fill must each use ICCBased CMYK");
 assert.equal(strokes.length,3,"faux-bold plus underline and strike must each use ICCBased CMYK strokes");
 for(let run=0;run<2;run++)for(let channel=0;channel<4;channel++){
  assert.ok(Math.abs(Number(fills[run][channel+1])-expectedFill[run][channel])<=0.001,
   "rich text fill "+run+" channel "+channel+" must match the output ICC transform");
 }
 for(const stroke of strokes)for(let channel=0;channel<4;channel++){
  assert.ok(Math.abs(Number(stroke[channel+1])-expectedStroke[channel])<=0.001,
   "text decoration channel "+channel+" must match the output ICC transform");
 }
 assert.ok(!pdf.includes(" rg")&&!pdf.includes(" RG"),"strict CMYK rich text must not emit RGB color operators");
 assert.equal(doc.report().colorOperators.cmyk,5,"preflight must count both ICCBased text fills and all three ICCBased text strokes");
});
test("CMYK/PDF-X: RGB fill and stroke vectors emit destination-profile channel values",()=>{
 const profileBytes=buildMinimalPdfxOutputProfile(2);
 const source=IccProfile.parse(buildSrgbProfile()), destination=IccProfile.parse(profileBytes);
 const transform=new ColorTransform(source,destination,{intent:"relative",blackPointCompensation:true});
 const expectedFill=transform.convertColor([1,0,0]);
 const expectedStroke=transform.convertColor([0,1,0]);
 for(const profile of ["cmyk","pdfx-1a","pdfx-3","pdfx-4"]){
  const doc=new PdfDocument({
   profile,iccCmyk:profileBytes,
   ...(profile==="cmyk"?{requireIccColorManagement:true}:{outputConditionIdentifier:"Test vector ICC"}),
   compress:false,
  });
  doc.rect(10,10,30,20,{fill:"#ff0000",stroke:"#00ff00",lineWidth:1});
  const pdf=doc.toBuffer().toString("latin1");
  const fillPattern=profile==="cmyk"
   ? /\/CSICC cs ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) scn/
   : /([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) k/;
  const strokePattern=profile==="cmyk"
   ? /\/CSICC CS ([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) SCN/
   : /([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) K/;
  const fill=pdf.match(fillPattern), stroke=pdf.match(strokePattern);
  assert.ok(fill,profile+" must serialize the red fill as CMYK");
  assert.ok(stroke,profile+" must serialize the green stroke as CMYK");
  for(let i=0;i<4;i++){
   assert.ok(Math.abs(Number(fill[i+1])-expectedFill[i])<=0.001,profile+" fill channel "+i+" must match the RGB-to-output ICC transform");
   assert.ok(Math.abs(Number(stroke[i+1])-expectedStroke[i])<=0.001,profile+" stroke channel "+i+" must match the RGB-to-output ICC transform");
  }
  assert.ok(!pdf.includes(" rg")&&!pdf.includes(" RG"),profile+" must not leave RGB fill or stroke operators");
 }
});
test("CMYK: pure-K text overprints by default and honors explicit opt-out",()=>{
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")};
 const automatic=new PdfDocument({profile:"cmyk",fonts,compress:false});
 automatic.text("Negro de una sola tinta",10,10,{color:{c:0,m:0,y:0,k:100}});
 const automaticPdf=automatic.toBuffer().toString("latin1");
 assert.ok(automaticPdf.includes("/OP true /op true /OPM 1"),
  "CMYK default pure-K text should create the overprint graphics state");
 assert.ok(automaticPdf.includes("/GSov gs"),
  "pure-K text should activate the overprint graphics state locally");
 const disabled=new PdfDocument({profile:"cmyk",fonts,overprintBlackText:false,compress:false});
 disabled.text("Negro sin sobreimpresión",10,10,{color:{c:0,m:0,y:0,k:100}});
 const disabledPdf=disabled.toBuffer().toString("latin1");
 assert.ok(!disabledPdf.includes("/OP true /op true /OPM 1"),
  "explicit false must suppress the black-text overprint graphics state");
 assert.ok(!disabledPdf.includes("/GSov gs"),
  "explicit false must not emit a local overprint activation");
});
test("CMYK: Separation and DeviceN honor explicit overprint independently",()=>{
 const enabled=new PdfDocument({profile:"cmyk",overprintBlackText:false,compress:false});
 enabled.rect(10,10,20,20,{fill:spotColor("Overprint Spot",{c:0,m:100,y:0,k:0},0.8,{overprint:true})});
 enabled.rect(35,10,20,20,{fill:deviceNColor(
  ["Overprint A","Overprint B"],
  [{c:0,m:100,y:0,k:0},{c:100,m:0,y:0,k:0}],
  [0.6,0.4],
  {overprint:true},
 )});
 const pdf=enabled.toBuffer().toString("latin1");
 assert.ok(pdf.includes("/OP true /op true /OPM 1"),
  "explicit overprint on spot and DeviceN colors must create the shared graphics state");
 assert.ok(pdf.split("/GSov gs").length-1>=2,
  "both Separation and DeviceN painting operators must activate overprint");
 const disabled=new PdfDocument({profile:"cmyk",compress:false});
 disabled.rect(10,10,20,20,{fill:spotColor("Knockout Spot",{c:0,m:100,y:0,k:0},0.8)});
 disabled.rect(35,10,20,20,{fill:deviceNColor(
  ["Knockout A","Knockout B"],
  [{c:0,m:100,y:0,k:0},{c:100,m:0,y:0,k:0}],
  [0.6,0.4],
 )});
 const knockoutPdf=disabled.toBuffer().toString("latin1");
 assert.ok(!knockoutPdf.includes("/OP true /op true /OPM 1"),
  "spot and DeviceN colors without overprint must retain knockout behavior");
 assert.ok(!knockoutPdf.includes("/GSov gs"),
  "no local overprint activation should be emitted for knockout spot inks");
});

test("CMYK TAC ignores spot alternate preview coverage and measures actual ink tints",()=>{
 const spot=new PdfDocument({profile:"cmyk"});
 spot.rect(10,10,20,20,{fill:spotColor("Heavy Preview Spot",
  {c:100,m:100,y:100,k:100},0.25)});
 assert.equal(spot.report().maxVectorTac,25,
  "a spot plate's TAC is its emitted tint; its CMYK alternate is only a preview");
 const deviceN=new PdfDocument({profile:"cmyk"});
 deviceN.rect(10,10,20,20,{fill:deviceNColor(
  ["Heavy Preview A","Heavy Preview B"],
  [{c:100,m:100,y:100,k:100},{c:100,m:100,y:100,k:100}],
  [0.6,0.55],
 )});
 assert.equal(deviceN.report().maxVectorTac,115,
  "DeviceN TAC must sum the emitted colorant tints, not the separate CMYK preview alternates");
});
 
test("CMYK preflight rounds fractional vector TAC upward at the safety threshold",()=>{
 const doc=new PdfDocument({profile:"cmyk"});
 doc.rect(10,10,20,20,{fill:{c:100,m:100,y:100,k:30.2}});
 const report=doc.report();
 assert.equal(report.maxVectorTac,331,
  "330.2% ink coverage must be reported conservatively as 331%, never rounded down to 330%");
 assert.ok(report.warnings.some(w=>w.includes("331 %")),
  "a fractional TAC above the 330% default limit must trigger a warning");
});

test("CMYK preflight reports maximum vector and spot-ink TAC without claiming overlap analysis",()=>{
 const process=new PdfDocument({profile:"cmyk"});
 process.rect(10,10,40,30,{fill:{c:100,m:100,y:100,k:40}});
 const processReport=process.report();
 assert.equal(processReport.maxVectorTac,340,"process CMYK vector TAC must sum all four emitted channels");
 assert.ok(processReport.warnings.some(w=>w.includes("Color vectorial/texto")&&w.includes("340 %")),
  "vector colors above 330% must trigger an actionable TAC warning");
 assert.ok(processReport.warnings.some(w=>w.includes("no suma solapamientos")),
  "the report must disclose that it does not composite overlapping vector objects");
 const safe=new PdfDocument({profile:"cmyk"});
 safe.rect(10,10,40,30,{fill:{c:70,m:60,y:50,k:30}});
 assert.equal(safe.report().maxVectorTac,210);
 assert.ok(!safe.report().warnings.some(w=>w.includes("Color vectorial/texto")));
 const textDoc=new PdfDocument({profile:"cmyk",fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 textDoc.text("TAC alto",10,10,{color:{c:100,m:100,y:100,k:40}});
 assert.equal(textDoc.report().maxVectorTac,340,"text glyph fill colors must contribute to vector TAC");
 const spots=new PdfDocument({profile:"cmyk"});
 spots.rect(10,10,20,20,{fill:spotColor("TAC Spot", {c:0,m:0,y:0,k:0},0.85)});
 spots.rect(35,10,20,20,{fill:deviceNColor(["Ink A","Ink B"],[
  {c:0,m:0,y:0,k:0},{c:0,m:0,y:0,k:0}
 ],[0.6,0.55])});
 assert.equal(spots.report().maxVectorTac,115,
  "spot and DeviceN TAC must sum their actual tint channels, not their CMYK preview alternates");
});
test("CMYK preflight flags approximate RGB conversion when no valid ICC transform is available",()=>{
 const shapes=new PdfDocument({profile:"cmyk"});
 shapes.rect(10,10,40,30,{fill:"#ff0000"});
 const shapeReport=shapes.report();
 assert.ok(shapeReport.warnings.some(w=>w.includes("conversión RGB→CMYK aproximada sin perfiles ICC")),
  "RGB vector conversion without ICC must not be presented as print-managed CMYK");
 const pixels=tinyPng({width:1,height:1,colorType:2,raw:Buffer.from([0,255,0,0])});
 const images=new PdfDocument({profile:"cmyk"});
 images.image(pixels,{width:72,height:72});
 const imageReport=images.report();
 assert.ok(imageReport.warnings.some(w=>w.includes("conversión RGB→CMYK aproximada sin perfiles ICC")),
  "RGB image conversion without ICC must be reported as approximate");
 assert.equal(imageReport.images[0].colorSpace,"CMYK");
 const grayFallback=new PdfDocument({profile:"cmyk"});
 grayFallback.image(tinyPng({colorType:0,raw:Buffer.from([0,128])}),{width:72,height:72});
 assert.ok(grayFallback.report().warnings.some(w=>w.includes("escala de grises a tinta negra K sin perfil ICC")),
  "unprofiled grayscale fallback must be reported explicitly");
 assert.equal(grayFallback.report().images[0].colorSpace,"CMYK");
 const disabled=new PdfDocument({profile:"cmyk",iccCmyk:buildMinimalPdfxOutputProfile(2),colorManagement:false});
 disabled.rect(10,10,40,30,{fill:"#ff0000"});
 disabled.rect(55,10,40,30,{fill:"#808080"});
 assert.ok(disabled.report().warnings.some(w=>w.includes("conversión RGB→CMYK aproximada sin perfiles ICC")),
  "colorManagement=false must report approximate conversion for chromatic and neutral RGB vectors even when a destination profile is supplied");
});

test("image preflight reports only alpha masks retained in the generated PDF",()=>{
 const rgba=tinyPng({width:1,height:1,colorType:6,raw:Buffer.from([0,200,40,20,128])});
 const flattened=new PdfDocument({profile:"pdfa-1b"});
 flattened.image(rgba,{width:72,height:72});
 const flatReport=flattened.report();
 assert.equal(flatReport.images[0].hasAlpha,false,"flattened alpha must not be reported as retained PDF transparency");
 assert.ok(!flattened.toBuffer().toString("latin1").includes("/SMask"),"PDF/A-1 must flatten the source alpha channel");
 const transparent=new PdfDocument({profile:"pdf"});
 transparent.image(rgba,{width:72,height:72});
 const alphaReport=transparent.report();
 assert.equal(alphaReport.images[0].hasAlpha,true,"an emitted soft mask must be reported as retained transparency");
 assert.ok(transparent.toBuffer().toString("latin1").includes("/SMask"),"profiles supporting transparency must retain the soft mask");
});
test("builds an sRGB ICC profile with a valid ICC signature",()=>{const profile=buildSrgbProfile();assert.ok(Buffer.isBuffer(profile));assert.ok(profile.length>=132);assert.equal(profile.toString("latin1",36,40),"acsp");});
test("ICC: accepts supported v2/v4 profiles and rejects unknown major versions",()=>{
 const base=Buffer.from(buildSrgbProfile());
 assert.ok([2,4].includes(base[8]),"generated sRGB fixture must use a supported ICC version");
 assert.doesNotThrow(()=>IccProfile.parse(base));
 const unsupported=Buffer.from(base);
 unsupported[8]=5;
 assert.throws(()=>IccProfile.parse(unsupported),/Versión ICC no soportada: 5/);
});
test("ICC: validates BCD version, D50 PCS illuminant, rendering intent and reserved header bytes",()=>{
 const base=Buffer.from(buildSrgbProfile());
 assert.doesNotThrow(()=>IccProfile.parse(base));
 const invalid=[];
 for(const [offset,value] of [[9,0xa0],[9,0x0a],[10,1],[11,1]]) {
  const profile=Buffer.from(base);profile[offset]=value;invalid.push(profile);
 }
 for(const offset of [68,72,76]) {
  const profile=Buffer.from(base);profile.writeInt32BE(profile.readInt32BE(offset)+65536,offset);invalid.push(profile);
 }
 const badIntent=Buffer.from(base);badIntent.writeUInt32BE(4,64);invalid.push(badIntent);
 for(const offset of [100,127]) {const profile=Buffer.from(base);profile[offset]=1;invalid.push(profile);}
 for(const profile of invalid) assert.throws(()=>IccProfile.parse(profile));
});
test("ICC: rejects incomplete RGB matrix/TRC transforms with a precise error",()=>{
 const base=Buffer.from(buildSrgbProfile());
 const count=base.readUInt32BE(128);
 let trcEntry=-1;
 for(let i=0;i<count;i++){
  const p=132+i*12;
  if(base.toString("latin1",p,p+4)==="rTRC"){trcEntry=p;break;}
 }
 assert.ok(trcEntry>=132,"fixture must contain an RGB TRC tag");
 const incomplete=Buffer.from(base);
 incomplete.write("xTRC",trcEntry,"latin1");
 assert.throws(()=>IccProfile.parse(incomplete),/Perfil ICC RGB con matriz\/TRC incompleto; faltan etiquetas: rTRC/);
});
test("ICC: rejects unaligned tag offsets and partial tag-data overlaps",()=>{
 const base=Buffer.from(buildSrgbProfile());
 const count=base.readUInt32BE(128);
 assert.ok(count>=2,"fixture must contain multiple ICC tags");
 const first=132,second=144;
 const firstOffset=base.readUInt32BE(first+4),firstSize=base.readUInt32BE(first+8);
 assert.ok(firstSize>4,"fixture first ICC tag must be large enough for overlap test");
 const unaligned=Buffer.from(base);
 unaligned.writeUInt32BE(firstOffset+1,second+4);
 assert.throws(()=>IccProfile.parse(unaligned),/Etiqueta ICC no alineada a 4 bytes/);
 const overlap=Buffer.from(base);
 overlap.writeUInt32BE(firstOffset+4,second+4);
 assert.throws(()=>IccProfile.parse(overlap),/Etiquetas ICC solapadas parcialmente/);
 const shared=Buffer.from(base);
 shared.writeUInt32BE(firstOffset,second+4);
 shared.writeUInt32BE(firstSize,second+8);
 assert.doesNotThrow(()=>IccProfile.parse(shared),"ICC may share an identical tag-data block");
});

test("ZIP: decodifica nombres heredados CP437 cuando el bit UTF-8 está desactivado",()=>{
 const archive=zip("a.txt","legacy filename");
 const centralOffset=archive.readUInt32LE(archive.length-22+16);
 // 0x82 es 'é' en CP437; se aplica el mismo byte al nombre local y al central.
 archive[30]=0x82;
 archive[centralOffset+46]=0x82;
 const reader=new ZipReader(archive);
 assert.deepEqual(reader.names(),["é.txt"]);
 assert.equal(reader.text("é.txt"),"legacy filename");
});
test("ZIP: el bit UTF-8 obliga a validar UTF-8 y no aplica CP437 como fallback",()=>{
 const archive=zip("a.txt","utf8");
 const centralOffset=archive.readUInt32LE(archive.length-22+16);
 archive[30]=0x82;
 archive[centralOffset+46]=0x82;
 archive.writeUInt16LE(0x0800,6);
 archive.writeUInt16LE(0x0800,centralOffset+8);
 assert.throws(()=>new ZipReader(archive),/UTF-8 inválido/);
});
function unicodePathExtra(rawName, unicodeName, version=1, crc=crc32(Buffer.from(rawName))) {
 const value=Buffer.alloc(5+Buffer.byteLength(unicodeName));value[0]=version;value.writeUInt32LE(crc,1);Buffer.from(unicodeName).copy(value,5);
 const field=Buffer.alloc(4+value.length);field.writeUInt16LE(0x7075);field.writeUInt16LE(value.length,2);value.copy(field,4);return field;
}
test("ZIP: Unicode Path 0x7075 sustituye el nombre cuando CRC y UTF-8 son válidos",()=>{
 const extra=unicodePathExtra("a.txt","é.txt");const reader=new ZipReader(zip("a.txt","unicode path",false,Buffer.alloc(0),extra));
 assert.deepEqual(reader.names(),["é.txt"]);assert.equal(reader.text("é.txt"),"unicode path");
});
test("ZIP: el indicador UTF-8 hace autoritativo el nombre y omite Unicode Path contradictorio",()=>{
 const rawName="é.txt",extra=unicodePathExtra(rawName,"ruta-alternativa.txt");
 const archive=zip(rawName,"utf8 filename wins",false,Buffer.alloc(0),extra);
 const centralOffset=archive.readUInt32LE(archive.length-22+16);
 archive.writeUInt16LE(0x0800,6);
 archive.writeUInt16LE(0x0800,centralOffset+8);
 const reader=new ZipReader(archive);
 assert.deepEqual(reader.names(),[rawName]);
 assert.equal(reader.text(rawName),"utf8 filename wins");
 assert.equal(reader.has("ruta-alternativa.txt"),false);
});
test("ZIP: Unicode Path con CRC distinto se ignora",()=>{
 const extra=unicodePathExtra("a.txt","é.txt",1,0);assert.deepEqual(new ZipReader(zip("a.txt","fallback",false,Buffer.alloc(0),extra)).names(),["a.txt"]);
});
test("ZIP: Unicode Path con versión desconocida se ignora",()=>{
 const extra=unicodePathExtra("a.txt","é.txt",2);assert.deepEqual(new ZipReader(zip("a.txt","version",false,Buffer.alloc(0),extra)).names(),["a.txt"]);
});
test("ZIP: Unicode Path con UTF-8 inválido y CRC coincidente se rechaza",()=>{
 const raw=Buffer.from("a.txt"),value=Buffer.concat([Buffer.from([1]),(()=>{const b=Buffer.alloc(4);b.writeUInt32LE(crc32(raw));return b;})(),Buffer.from([0xc3,0x28])]);
 const extra=Buffer.alloc(4+value.length);extra.writeUInt16LE(0x7075);extra.writeUInt16LE(value.length,2);value.copy(extra,4);
 assert.throws(()=>new ZipReader(zip("a.txt","bad",false,Buffer.alloc(0),extra)),/UTF-8 inválido/);
});
test("ZIP: lee una entrada válida y valida tamaños y CRC-32",()=>{const z=new ZipReader(zip("word/document.xml","<w:document/>"));assert.equal(z.text("word/document.xml"),"<w:document/>");assert.equal(z.read("missing"),null);});
test("ZIP: reader keeps a private snapshot of the archive buffer",()=>{
 const archive=zip("word/document.xml","<w:document>stable</w:document>");
 const reader=new ZipReader(archive);
 archive.fill(0);
 assert.equal(reader.text("word/document.xml"),"<w:document>stable</w:document>");
});
test("ZIP/DOCX: rechaza UTF-8 malformado en las partes de texto en vez de sustituir bytes",()=>{const invalid=zip("word/document.xml",Buffer.from([0xc3,0x28]));const reader=new ZipReader(invalid);assert.throws(()=>reader.text("word/document.xml"),/no contiene UTF-8 válido/);assert.throws(()=>readDocx(invalid),/no contiene UTF-8 válido/);});
test("ZIP/DOCX: decodifica XML OOXML UTF-16LE y UTF-16BE con y sin BOM",()=>{
 const xml='<?xml version="1.0" encoding="UTF-16"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hola 東京</w:t></w:r></w:p></w:body></w:document>';
 const le=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(xml,"utf16le")]);
 const bePayload=Buffer.from(xml,"utf16le").swap16();
 const be=Buffer.concat([Buffer.from([0xfe,0xff]),bePayload]);
 const leNoBom=Buffer.from(xml,"utf16le");
 const beNoBom=Buffer.from(xml,"utf16le").swap16();
 for(const [label,payload] of [["UTF-16LE BOM",le],["UTF-16BE BOM",be],["UTF-16LE signature",leNoBom],["UTF-16BE signature",beNoBom]]){
  const archive=zip("word/document.xml",payload);
  assert.equal(new ZipReader(archive).text("word/document.xml"),xml,label);
  const model=readDocx(archive);
  assert.ok(model.blocks.some(block=>block.t==="p"&&block.spans.some(span=>span.text.includes("Hola 東京"))),label);
 }
});
test("ZIP/DOCX: rejects truncated UTF-16 text instead of silently dropping a byte",()=>{
 const invalid=zip("word/document.xml",Buffer.from([0xff,0xfe,0x3c]));
 assert.throws(()=>new ZipReader(invalid).text("word/document.xml"),/no contiene UTF-16 válido/);
});test("ZIP/DOCX: verifies that XML encoding declarations match the stored bytes",()=>{
 const mismatchUtf8=zip("word/document.xml",'<?xml version="1.0" encoding="UTF-16"?><w:document/>');
 const mismatchUtf16=zip("word/document.xml",Buffer.from('<?xml version="1.0" encoding="UTF-8"?><w:document/>',"utf16le"));
 const unsupported=zip("word/document.xml",'<?xml version="1.0" encoding="ISO-8859-1"?><w:document/>');
 assert.throws(()=>new ZipReader(mismatchUtf8).text("word/document.xml"),/declara la codificación UTF-16, incompatible/);
 assert.throws(()=>new ZipReader(mismatchUtf16).text("word/document.xml"),/declara la codificación UTF-8, incompatible/);
 assert.throws(()=>new ZipReader(unsupported).text("word/document.xml"),/declara la codificación ISO-8859-1, incompatible/);
 const validLe=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('<?xml version="1.0" encoding="UTF-16LE"?><root/>',"utf16le")]);
 const validBe=Buffer.concat([Buffer.from([0xfe,0xff]),Buffer.from('<?xml version="1.0" encoding="UTF-16BE"?><root/>',"utf16le").swap16()]);
 assert.match(new ZipReader(zip("word/document.xml",validLe)).text("word/document.xml"),/<root\/>/);
 assert.match(new ZipReader(zip("word/document.xml",validBe)).text("word/document.xml"),/<root\/>/);
});
test("ZIP: valida el encuadre de campos extra locales y centrales",()=>{
 const validExtra=Buffer.from([0xfe,0xca,0,0]);
 const valid=zip("a.txt","ok",false,Buffer.alloc(0),validExtra);
 assert.equal(new ZipReader(valid).text("a.txt"),"ok","well-formed opaque extra fields remain supported");
 const truncatedHeader=zip("a.txt","ok",false,Buffer.alloc(0),Buffer.from([0xfe,0xca]));
 assert.throws(()=>new ZipReader(truncatedHeader),/Campo extra ZIP truncado \(central\)/);
 const truncatedPayload=zip("a.txt","ok",false,Buffer.alloc(0),Buffer.from([0xfe,0xca,3,0,0x41]));
 assert.throws(()=>new ZipReader(truncatedPayload),/Longitud de campo extra ZIP fuera de límites \(central\)/);
 const localOnly=Buffer.from(valid);
 const localNameLength=localOnly.readUInt16LE(26);
 localOnly.writeUInt16LE(2,28);
 localOnly[30+localNameLength]=0xfe;
 localOnly[31+localNameLength]=0xca;
 assert.throws(()=>new ZipReader(localOnly),/Campo extra ZIP truncado \(local\)/);
});
test("ZIP: CRC-32 usa el vector de comprobación estándar ISO-HDLC",()=>{
 const fixture=zip("crc.txt","123456789");
 assert.equal(fixture.readUInt32LE(14),0xcbf43926);
 const reader=new ZipReader(fixture);
 assert.equal(reader.text("crc.txt"),"123456789");
});

test("ZIP: acepta comentarios con firmas EOCD falsas embebidas",()=>{const comment=Buffer.alloc(22);comment.writeUInt32LE(0x06054b50,0);const z=new ZipReader(zip("a.txt","ok",false,comment));assert.equal(z.text("a.txt"),"ok");});
test("ZIP: rechaza CRC o tamaños locales distintos del directorio central",()=>{const b=zip("a.txt","x");const bad=Buffer.from(b);bad.writeUInt32LE(0,14);assert.throws(()=>new ZipReader(bad),/CRC o tamaños de cabecera local ZIP incompatibles/);});
test("ZIP: rechaza CRC incorrecto",()=>{const z=new ZipReader(zip("a.txt","payload",true));assert.throws(()=>z.read("a.txt"),/CRC-32/);});
test("ZIP: rechaza EOCD truncado y offsets fuera de rango",()=>{const b=zip("a.txt","x");assert.throws(()=>new ZipReader(b.subarray(0,b.length-3)),/ZIP/);const x=Buffer.from(b);x.writeUInt32LE(0xffffffff,x.length-22+16);assert.throws(()=>new ZipReader(x),/ZIP/);});
test("ZIP: rechaza contenedores multidisco",()=>{const b=zip("a.txt","x");const c=Buffer.from(b);c.writeUInt16LE(1,c.length-22+4);assert.throws(()=>new ZipReader(c),/multidisco/);});
test("rejects a malformed ZIP/DOCX container",()=>{assert.throws(()=>new ZipReader(Buffer.from("not a zip")),/No es un archivo ZIP\/DOCX válido/);});

test("DOCX: PAGE fields are exact and PAGEREF remains a reference result",()=>{
 const documentXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
  '<w:p><w:fldSimple w:instr="PAGEREF target \\h"><w:r><w:t>simple reference</w:t></w:r></w:fldSimple></w:p>'+
  '<w:p><w:fldSimple w:instr="PAGE \\* MERGEFORMAT"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p>'+
  '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGEREF target \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>complex reference</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'+
  '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE \\* MERGEFORMAT </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'+
  '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>NUMPAGES</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'+
  '</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",documentXml]]));
 const paragraphs=model.blocks.filter(block=>block.t==="p");
 const value=paragraph=>paragraph.spans.map(span=>span.text).join("");
 assert.equal(value(paragraphs[0]),"simple reference","simple PAGEREF must retain its cached result");
 assert.equal(value(paragraphs[1]),"\uE000","simple PAGE in the document body must become a deferred page field");
 assert.equal(value(paragraphs[2]),"complex reference","complex PAGEREF must retain its cached result");
 assert.equal(value(paragraphs[3]),"\uE000","complex PAGE in the document body must become a deferred page field");
 assert.equal(value(paragraphs[4]),"\uE001","complex NUMPAGES in the document body must become a deferred total-pages field");
 assert.ok(!model.warnings.some(warning=>/PAGE y NUMPAGES del cuerpo principal conservan su resultado almacenado/.test(warning)),"resolved body fields must not emit the cached-value warning");
});
test("DOCX: resolves PAGE and NUMPAGES dynamically in body content after pagination",()=>{
 const field=(name,cached)=>'<w:p><w:fldSimple w:instr="'+name+'"><w:r><w:t>'+cached+'</w:t></w:r></w:fldSimple></w:p>';
 const documentXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
  field("PAGE","99")+field("NUMPAGES","99")+
  '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'+
  field("PAGE","99")+
  '</w:body></w:document>';
 const converted=convertDocx(zipPackage([["word/document.xml",documentXml]]),{
  compress:false,
  fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")},
 });
 assert.equal(converted.doc.pageCount,2,"explicit page break must produce two pages");
 assert.ok(!converted.warnings.some(warning=>/PAGE y NUMPAGES del cuerpo principal/.test(warning)));
 const pdf=converted.doc.toBuffer().toString("latin1");
 assert.ok(!pdf.includes("\uE000")&&!pdf.includes("\uE001"),"private field markers must not leak into the PDF");
 // Decode compressed PDF streams and inspect the embedded ToUnicode map:
 // dynamic values 1/2 must be present, while cached "99" must be absent.
 const decodedStreams=[...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(match=>{
  const bytes=Buffer.from(match[1],"latin1");
  try{return inflateSync(bytes).toString("latin1");}catch{return match[1];}
 }).join("\n");
 assert.match(decodedStreams,/<[0-9A-F]{4}>\s*<0031>/);
 assert.match(decodedStreams,/<[0-9A-F]{4}>\s*<0032>/);
 assert.doesNotMatch(decodedStreams,/<[0-9A-F]{4}>\s*<0039>/);
});
test("DOCX: preserves horizontal bar chart orientation in the PDF renderer",()=>{
 const documentXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><w:body><w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>';
 const relationships='<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/></Relationships>';
 const chartXml='<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:ser><c:tx><c:v>Serie A</c:v></c:tx><c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>3</c:v></c:pt><c:pt idx="1"><c:v>-2</c:v></c:pt></c:numCache></c:numRef></c:val><c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>Uno</c:v></c:pt><c:pt idx="1"><c:v>Dos</c:v></c:pt></c:strCache></c:strRef></c:cat></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>';
 const model=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",chartXml]]));
 const chart=model.blocks.find(block=>block.t==="chart");
 assert.ok(chart,"the chart must be parsed");
 assert.equal(chart.spec.kind,"bar");
 assert.equal(chart.spec.orientation,"horizontal");
 assert.equal(model.warnings.some(w=>w.includes("se dibuja con columnas verticales")),false);
 const series=[{name:"Serie A",values:[3,-2]},{name:"Serie B",values:[1,4]}];
 const horizontal=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 horizontal.groupedBarChart({x:20,y:20,width:360,height:180,labels:["Uno","Dos"],series,orientation:"horizontal"});
 const vertical=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 vertical.groupedBarChart({x:20,y:20,width:360,height:180,labels:["Uno","Dos"],series,orientation:"vertical"});
 const stacked=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 stacked.groupedBarChart({x:20,y:20,width:360,height:180,labels:["Uno","Dos"],series,stacked:true,orientation:"horizontal"});
 const horizontalPdf=horizontal.toBuffer();
 const verticalPdf=vertical.toBuffer();
 const stackedPdf=stacked.toBuffer();
 assert.notDeepEqual(horizontalPdf,verticalPdf,"horizontal charts must use a distinct horizontal layout");
 assert.notDeepEqual(horizontalPdf,stackedPdf,"horizontal grouped and stacked charts must use distinct layouts");
});

test("DOCX: renders standard and stacked area charts as filled areas",()=>{
 const documentXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><w:body><w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>';
 const relationships='<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/></Relationships>';
 for(const [grouping,stacked] of [["standard",false],["stacked",true]]){
  const chartXml='<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:areaChart><c:grouping val="'+grouping+'"/><c:ser><c:tx><c:v>Serie A</c:v></c:tx><c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>3</c:v></c:pt><c:pt idx="1"><c:v>-2</c:v></c:pt></c:numCache></c:numRef></c:val><c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>Uno</c:v></c:pt><c:pt idx="1"><c:v>Dos</c:v></c:pt></c:strCache></c:strRef></c:cat></c:ser><c:ser><c:tx><c:v>Serie B</c:v></c:tx><c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>1</c:v></c:pt><c:pt idx="1"><c:v>4</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:areaChart></c:plotArea></c:chart></c:chartSpace>';
  const model=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",chartXml]]));
  const chart=model.blocks.find(block=>block.t==="chart");
  assert.ok(chart,"area chart must be parsed");
  assert.equal(chart.spec.kind,"area");
  assert.equal(chart.spec.stacked,stacked);
  const pdf=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
  pdf.areaChart({x:20,y:20,width:360,height:180,labels:chart.spec.labels,series:chart.spec.series,stacked:chart.spec.stacked});
  assert.ok(pdf.toBuffer().includes(Buffer.from(" m ")), "area chart PDF must contain drawing operators");
 }
 const standard=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 standard.areaChart({x:20,y:20,width:360,height:180,labels:["A","B"],series:[{name:"A",values:[3,2]},{name:"B",values:[1,4]}]});
 const stacked=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 stacked.areaChart({x:20,y:20,width:360,height:180,labels:["A","B"],series:[{name:"A",values:[3,2]},{name:"B",values:[1,4]}],stacked:true});
 assert.notDeepEqual(standard.toBuffer(),stacked.toBuffer(),"standard and stacked areas must use distinct geometry");
});

test("DOCX: does not flatten 3D area charts into 2D charts",()=>{
 const documentXml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><w:body><w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>';
 const relationships='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/></Relationships>';
 const chartXml='<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:area3DChart><c:grouping val="standard"/></c:area3DChart></c:plotArea></c:chart></c:chartSpace>';
 const model=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",chartXml]]));
 assert.equal(model.blocks.some(block=>block.t==="chart"),false,"3D area charts must not be flattened into 2D");
 assert.ok(model.warnings.some(w=>w.includes("Gráfico de área 3D no soportado")),"unsupported 3D charts must produce a specific warning");
});

test("DOCX: normalizes percent-stacked chart series per category",()=>{
 const documentXml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><w:body><w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>';
 const relationships='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/></Relationships>';
 const series=(name,values)=>'<c:ser><c:tx><c:v>'+name+'</c:v></c:tx><c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>A</c:v></c:pt><c:pt idx="1"><c:v>B</c:v></c:pt><c:pt idx="2"><c:v>C</c:v></c:pt></c:strCache></c:strRef></c:cat><c:val><c:numRef><c:numCache>'+values.map((v,i)=>'<c:pt idx="'+i+'"><c:v>'+v+'</c:v></c:pt>').join('')+'</c:numCache></c:numRef></c:val></c:ser>';
 const chartXml='<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="percentStacked"/>'+series("Uno",[30,-2,0])+series("Dos",[70,-6,0])+'</c:barChart></c:plotArea></c:chart></c:chartSpace>';
 const model=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",chartXml]]));
 const chart=model.blocks.find(block=>block.t==="chart");
 assert.ok(chart,"percent-stacked chart must be parsed");
 assert.equal(chart.spec.stacked,true);
 assert.equal(chart.spec.percent,true);
 assert.deepEqual(chart.spec.series.map(s=>s.values),[[30,-25,0],[70,-75,0]]);
 const incompleteCategoryXml=chartXml.replace('<c:pt idx="2"><c:v>C</c:v></c:pt></c:strCache></c:strRef></c:cat>','</c:strCache></c:strRef></c:cat>');
 const categoryModel=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",incompleteCategoryXml]]));
 assert.deepEqual(categoryModel.blocks.find(block=>block.t==="chart").spec.labels,["A","B","C"],"the parser must use the most complete category cache across series");
 const hugeChartXml=chartXml.replace(series("Uno",[30,-2,0]),series("Uno",[1e308,-1e308,0])).replace(series("Dos",[70,-6,0]),series("Dos",[1e308,-1e308,0]));
 const hugeModel=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",hugeChartXml]]));
 assert.deepEqual(hugeModel.blocks.find(block=>block.t==="chart").spec.series.map(s=>s.values),[[50,-50,0],[50,-50,0]],"finite source values must normalize safely even when their direct sum would overflow");
 const shortChartXml=chartXml.replace(series("Dos",[70,-6,0]),series("Dos",[70,-6]));
 const shortModel=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",shortChartXml]]));
 const shortChart=shortModel.blocks.find(block=>block.t==="chart");
 assert.ok(shortChart,"chart with a shorter series cache must be parsed");
 assert.deepEqual(shortChart.spec.labels,["A","B","C"]);
 assert.deepEqual(shortChart.spec.series.map(s=>s.values),[[30,-25,0],[70,-75,0]],"missing category values must be padded with zero after percent normalization");
 const shortPdf=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 assert.doesNotThrow(()=>shortPdf.groupedBarChart({x:20,y:20,width:360,height:180,labels:shortChart.spec.labels,series:shortChart.spec.series,stacked:shortChart.spec.stacked,percent:shortChart.spec.percent}),"aligned OOXML series must be renderable");
 const pdf=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 pdf.groupedBarChart({x:20,y:20,width:360,height:180,labels:chart.spec.labels,series:chart.spec.series,stacked:chart.spec.stacked,percent:chart.spec.percent});
 const percentBarPdf=pdf.toBuffer();
 const plainBar=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 plainBar.groupedBarChart({x:20,y:20,width:360,height:180,labels:chart.spec.labels,series:chart.spec.series,stacked:chart.spec.stacked,percent:false});
 assert.notDeepEqual(percentBarPdf,plainBar.toBuffer(),"percent-stacked bar axis must render percent units");
 const areaChartXml=chartXml.replace("<c:barChart>","<c:areaChart>").replace("</c:barChart>","</c:areaChart>");
 const areaModel=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",areaChartXml]]));
 const areaSpec=areaModel.blocks.find(block=>block.t==="chart").spec;
 assert.equal(areaSpec.kind,"area");
 assert.equal(areaSpec.percent,true);
 assert.deepEqual(areaSpec.series.map(s=>s.values),[[30,-25,0],[70,-75,0]]);
 const lineXml=chartXml.replace("<c:barChart>","<c:lineChart>").replace("</c:barChart>","</c:lineChart>");
 const lineModel=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",lineXml]]));
 assert.equal(lineModel.blocks.some(block=>block.t==="chart"),false,"percentStacked line charts must not be rendered with line semantics");
 assert.ok(lineModel.warnings.some(w=>w.includes("no válido para este tipo")),"unsupported percentStacked chart types must warn");
 const areaPdf=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 areaPdf.areaChart({x:20,y:20,width:360,height:180,labels:areaSpec.labels,series:areaSpec.series,stacked:true,percent:areaSpec.percent});
 const percentAreaPdf=areaPdf.toBuffer();
 const plainArea=new PdfDocument({compress:false,fonts:{regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")}});
 plainArea.areaChart({x:20,y:20,width:360,height:180,labels:areaSpec.labels,series:areaSpec.series,stacked:true,percent:false});
 assert.notDeepEqual(percentAreaPdf,plainArea.toBuffer(),"percent-stacked area axis must render percent units");
});

test("DOCX: does not misrepresent scatter or radar charts as line charts",()=>{
 const documentXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><w:body><w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>';
 const relationships='<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/></Relationships>';
 for(const chartType of ["scatter","radar"]){
  const chartXml='<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:'+chartType+'Chart/></c:plotArea></c:chart></c:chartSpace>';
  const model=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",relationships],["word/charts/chart1.xml",chartXml]]));
  assert.equal(model.blocks.some(block=>block.t==="chart"),false,chartType+" must not be rendered with line-chart semantics");
  assert.ok(model.warnings.some(w=>w.includes("Tipo de gráfico no soportado")),chartType+" must produce an explicit warning");
 }
});

test("DOCX: parses a minimal OOXML document and preserves Unicode text",()=>{
 const xml='<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hola, acción — 東京</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720"/></w:sectPr></w:body></w:document>';
 const model=readDocx(zip("word/document.xml",xml));
 assert.equal(model.blocks.length,1);
 assert.equal(model.blocks[0].t,"p");
 assert.equal(model.blocks[0].spans.map(x=>x.text).join(""),"Hola, acción — 東京");
 assert.equal(model.sections.length,1);
});

test("ZIP: descomprime DEFLATE con y sin descriptor de datos",()=>{
 const expected="Contenido OOXML comprimido — acción 東京";
 for(const descriptor of [false,true]){
  const z=new ZipReader(zipDeflated("word/document.xml",expected,descriptor));
  assert.equal(z.text("word/document.xml"),expected);
 }
});

test("ZIP: rejects trailing bytes outside the DEFLATE stream",()=>{
 for(const descriptor of [false,true]){
  const archive=zipDeflated(
   "word/document.xml",
   "<w:document>valid</w:document>",
   descriptor,
   true,
   null,
   Buffer.from([0xde,0xad,0xbe,0xef]),
  );
  const reader=new ZipReader(archive);
  assert.throws(
   ()=>reader.read("word/document.xml"),
   /datos sobrantes después del flujo deflate/,
   "compressed-size must cover exactly one complete DEFLATE stream",
  );
 }
});

test("ZIP: accepts an unsigned data descriptor when its CRC equals the optional signature",()=>{
 const payload=Buffer.from([0xac,0x0a,0x7a,0xd5]);
 assert.equal(crc32(payload),0x08074b50);
 const z=new ZipReader(zipDeflated("payload.bin","",true,false,payload));
 assert.deepEqual(z.read("payload.bin"),payload);
});

test("package exports route ESM and CommonJS consumers to the correct builds",async()=>{
 const esm=await import("mi-conversor-pdf");
 const cjs=require("mi-conversor-pdf");
 for(const name of ["PdfDocument","buildSrgbProfile","IccProfile","ColorTransform","convertDocx","appendDocx","readDocx","renderDocx","FontCatalog"]){
  assert.equal(typeof esm[name],"function",`missing ESM export: ${name}`);
  assert.equal(typeof cjs[name],"function",`missing CommonJS export: ${name}`);
 }
});

test("ZIP: rejects reserved flags, deflate-only flags on stored entries and unknown methods",()=>{
 const base=zip("a.txt","x");
 const central=30+Buffer.byteLength("a.txt")+1;
 const storedDeflateOption=Buffer.from(base);
 storedDeflateOption.writeUInt16LE(0x0002,6);
 storedDeflateOption.writeUInt16LE(0x0002,central+8);
 assert.throws(()=>new ZipReader(storedDeflateOption),/Opciones deflate inválidas/);
 const reserved=Buffer.from(base);
 reserved.writeUInt16LE(0x0020,6);
 reserved.writeUInt16LE(0x0020,central+8);
 assert.throws(()=>new ZipReader(reserved),/Indicadores ZIP no soportados/);
 const unknownMethod=Buffer.from(base);
 unknownMethod.writeUInt16LE(12,8);
 unknownMethod.writeUInt16LE(12,central+10);
 assert.throws(()=>new ZipReader(unknownMethod),/Método de compresión ZIP no soportado/);
});

test("XML: rejects malformed structures, invalid entities and resource exhaustion",()=>{
 const valid=parseXml('\uFEFF<?xml version="1.0"?><root note="a > b"><item><![CDATA[x < y]]></item><label>Tom &amp; Ana</label></root>');
 assert.equal(valid.attrs.note,"a > b");
 assert.equal(textOf(valid),"x < yTom & Ana");
 assert.equal(textOf(parseXml("<raíz><東京>válido</東京></raíz>")),"válido");
 const cases=[
  ["comentario","<root><!-- sin cierre",/comentario sin cierre/],
  ["CDATA","<root><![CDATA[sin cierre",/CDATA sin cierre/],
  ["instrucción","<?xml version='1.0'<root/>",/instrucción de procesamiento sin cierre/],
  ["etiqueta","<root attr='sin cierre></root>",/etiqueta sin cierre/],
  ["cierre cruzado","<root><child></root>",/se esperaba/],
  ["elemento abierto","<root><child/></root",/etiqueta sin cierre/],
  ["raíz duplicada","<root/><second/>",/más de un elemento raíz/],
  ["DOCTYPE","<!DOCTYPE root><root/>",/DOCTYPE no está admitido/],
  ["nombre inválido","<1root/>",/nombre de elemento inválido/],
  ["atributo inválido",'<root bad@name="x"/>',/nombre de atributo inválido/],
  ["QName inválido","<root><a:b:c/></root>",/nombre de elemento inválido/],
  ["prefijo vacío","<:root/>",/nombre de elemento inválido/],
  ["entidad desconocida","<root>&unknown;</root>",/entidad desconocida/],
  ["ampersand literal","<root>Tom & Ana</root>",/entidad sin punto y coma/],
  ["texto fuera de raíz","texto<root/>",/texto fuera del elemento raíz/],
  ["raíz ausente","<!-- vacío -->",/exactamente un elemento raíz/],
  ["cierre inesperado","</root>",/cierre inesperado/],
  ["atributo duplicado",'<root a="1" a="2"/>',/atributo duplicado/]
 ];
 for(const [label,input,expected] of cases)assert.throws(()=>parseXml(input),expected,`XML malformado: ${label}`);
 assert.throws(()=>parseXml("<w:root/>"),/prefijo namespace no declarado/,
  "qualified names must be rejected even when the document declares no namespaces");
 assert.throws(()=>parseXml("<root><w:child/></root>"),/prefijo namespace no declarado/,
  "a nested undeclared prefix must not bypass namespace validation");
 assert.throws(()=>parseXml('<root p:id="1"/>'),/prefijo namespace no declarado/,
  "qualified attributes must be validated even without namespace declarations");
 assert.throws(()=>parseXml('<p:root:child xmlns:p="urn:scope"/>'),/nombre de elemento inválido|QName no válido/,
  "a qualified XML name must contain exactly one colon");
 assert.throws(()=>parseXml('<:root xmlns="urn:scope"/>'),/nombre de elemento inválido|QName no válido/,
  "a qualified XML name must not have an empty prefix");
 assert.throws(()=>parseXml('<root: xmlns:root="urn:scope"/>'),/nombre de elemento inválido|QName no válido/,
  "a qualified XML name must not have an empty local name");
 assert.throws(()=>parseXml('<root xmlns:p:q="urn:scope"/>'),/nombre de atributo inválido|declaración de prefijo namespace no válida/,
  "a namespace declaration prefix must itself be an NCName");
 assert.throws(()=>parseXml('<root xmlns:p="urn:scope"><w:child/></root>'),/prefijo namespace no declarado/,
  "qualified element names must not use undeclared prefixes");
 assert.throws(()=>parseXml('<root xmlns:a="urn:ids" xmlns:b="urn:ids" a:id="1" b:id="2"/>'),
  /atributos duplicados por namespace/,
  "attributes with different prefixes but the same expanded name are duplicates");
 assert.throws(()=>parseXml('<root xmlns:xml="urn:wrong"/>'),/namespace reservado incompatible/,
  "the xml prefix must retain its reserved namespace URI");
 assert.throws(()=>parseXml('<root xmlns:p="urn:scope"><xmlns:child/></root>'),/prefijo xmlns está reservado/,
  "the xmlns prefix cannot be used as an element namespace");
 assert.doesNotThrow(()=>parseXml('<root xmlns="urn:default"><child xml:lang="es"/></root>'),
  "default namespaces and the implicit xml namespace must remain valid");
 assert.doesNotThrow(()=>parseXml('<root xmlns:p="urn:test"><p:child p:id="1"/></root>'),
  "declared prefixes must resolve on elements and attributes");
 assert.throws(()=>parseXml("<root><a><b/></a></root>",{maxDepth:2}),/profundidad máxima/);
 assert.throws(()=>parseXml("<root><a/><b/></root>",{maxNodes:2}),/número máximo de elementos/);
 assert.throws(()=>parseXml("<root/>",{maxInputLength:4}),/longitud máxima/);
 assert.throws(()=>parseXml("<root>\u0001</root>"),/carácter no permitido/);
});

test("XML: attribute dictionaries cannot be affected by prototype-like attribute names",()=>{
 const node=parseXml('<root __proto__="literal" constructor="safe" toString="text"/>');
 assert.equal(Object.getPrototypeOf(node.attrs),null,"parsed attributes must use a null prototype");
 assert.equal(node.attrs["__proto__"],"literal");
 assert.equal(node.attrs.constructor,"safe");
 assert.equal(node.attrs.toString,"text");
 assert.equal(Object.prototype.polluted,undefined,"XML attributes must never mutate Object.prototype");
});

test("ZIP: rejects unsafe entry paths, malformed UTF-8 names and configured resource limits",()=>{
 for(const name of ["../outside.xml","/absolute.xml","C:/outside.xml","word\\escape.xml","word/./document.xml","word//document.xml","word/../outside.xml","word/a?.xml","word/a#.xml"])
  assert.throws(()=>new ZipReader(zip(name,"x")),/Nombre de entrada ZIP no válido|Ruta de entrada ZIP no válida/);
 const invalidUtf8=zip("word/a.xml","x");
 const localName=invalidUtf8.indexOf(Buffer.from("word/a.xml"));
 const centralName=invalidUtf8.lastIndexOf(Buffer.from("word/a.xml"));
 invalidUtf8[localName+5]=0xff;invalidUtf8[centralName+5]=0xff;
 invalidUtf8.writeUInt16LE(0x0800,6);
 invalidUtf8.writeUInt16LE(0x0800,invalidUtf8.lastIndexOf(Buffer.from([0x50,0x4b,0x01,0x02]))+8);
 assert.throws(()=>new ZipReader(invalidUtf8),/UTF-8 inválido/);
 assert.throws(()=>new ZipReader(zip("a.txt","x"),{maxEntrySize:0}),/tamaño descomprimido máximo/);
 assert.throws(()=>new ZipReader(zip("a.txt","x"),{maxTotalUncompressedSize:0}),/tamaño descomprimido acumulado máximo/);
 assert.throws(()=>new ZipReader(zip("a.txt","x"),{maxEntries:0}),/máximo de entradas/);
 assert.throws(()=>new ZipReader(zip("a.txt","x"),{maxEntrySize:-1}),/Límite ZIP inválido/);
});

test("DOCX: reads OPC relationships when the Relationship element uses an XML prefix",()=>{
 const documentXml='<w:document xmlns:w="urn:w" xmlns:r="urn:r"><w:body><w:p/><w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/></w:sectPr></w:body></w:document>';
 const rels='<pkg:Relationships xmlns:pkg="http://schemas.openxmlformats.org/package/2006/relationships"><pkg:Relationship Id="rIdHeader" Target="header.xml" Type="header"/></pkg:Relationships>';
 const header='<w:hdr><w:p><w:r><w:t>Encabezado con prefijo OPC</w:t></w:r></w:p></w:hdr>';
 const model=readDocx(zipPackage([
  ["word/document.xml",documentXml],
  ["word/_rels/document.xml.rels",rels],
  ["word/header.xml",header]
 ]));
 const text=model.sections[0].headerBlocks.filter(block=>block.t==="p")
  .flatMap(block=>block.spans.map(span=>span.text)).join("");
 assert.equal(text,"Encabezado con prefijo OPC",
  "un prefijo XML válido en Relationship no debe impedir resolver el encabezado");
});
 
test("DOCX: blocks unsafe OPC relationship targets and duplicate relationship IDs",()=>{
 const documentXml='<w:document xmlns:w="urn:w" xmlns:r="urn:r"><w:body><w:p/><w:sectPr><w:headerReference w:type="default" r:id="rId1"/></w:sectPr></w:body></w:document>';
 for(const target of ["../../outside.xml","%2e%2e/%2e%2e/outside.xml","..%5coutside.xml","%ZZ/outside.xml","file:///outside.xml","//server/share.xml","/../outside.xml"]){
  const rels='<Relationships><Relationship Id="rId1" Target="'+target+'" Type="header"/></Relationships>';
  const model=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",rels]]));
  assert.ok(model.warnings.some(w=>w.includes("destino interno inseguro")),"unsafe target was not rejected: "+target);
 }
 const duplicateRels='<Relationships><Relationship Id="rId1" Target="header1.xml" Type="header"/><Relationship Id="rId1" Target="header2.xml" Type="header"/></Relationships>';
 const duplicate=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",duplicateRels],["word/header1.xml","<w:hdr/>"],["word/header2.xml","<w:hdr/>"]]));
 assert.ok(duplicate.warnings.some(w=>w.includes("Id duplicado")));
 const invalidMode='<Relationships><Relationship Id="rId1" Target="header.xml" TargetMode="external" Type="header"/></Relationships>';
 const mode=readDocx(zipPackage([["word/document.xml",documentXml],["word/_rels/document.xml.rels",invalidMode],["word/header.xml","<w:hdr/>"]]));
 assert.ok(mode.warnings.some(w=>w.includes("TargetMode no válido")));
 const danglingRels='<Relationships><Relationship Id="rId1" Target="missing-header.xml" Type="header"/></Relationships>';
 const dangling=readDocx(zipPackage([
  ["word/document.xml",documentXml],
  ["word/_rels/document.xml.rels",danglingRels]
 ]));
 assert.ok(dangling.warnings.some(w=>w.includes("destino interno no existe")&&w.includes("word/missing-header.xml")),
  "a relationship to a missing package part must be reported and excluded");
 assert.deepEqual(dangling.sections[0].headerBlocks,[],
  "a dangling header relationship must not be treated as a usable header");
});

test("ZIP: validates every local record and rejects a damaged unused entry",()=>{
 const pkg=zipPackage([["first.txt","one"],["second.txt","two"]]);
 const secondLocal=30+Buffer.byteLength("first.txt")+Buffer.byteLength("one");
 const damaged=Buffer.from(pkg);
 damaged.writeUInt32LE(0,secondLocal);
 assert.throws(()=>new ZipReader(damaged),/Cabecera local ZIP dañada/);
});

test("DOCX: rejects non-decimal and non-finite numeric geometry",()=>{
 const xml='<w:document><w:body><w:p/><w:sectPr><w:pgSz w:w="Infinity" w:h="1e309"/><w:cols w:num="0x2" w:space="-10"/></w:sectPr></w:body></w:document>';
 const model=readDocx(zip("word/document.xml",xml));
 assert.equal(model.sections[0].w,595.3);
 assert.equal(model.sections[0].h,841.9);
 assert.equal(model.sections[0].cols,undefined);
 assert.ok(model.warnings.some(w=>w.includes("entero positivo seguro")));
 assert.ok(model.warnings.some(w=>w.includes("entero no negativo válido")));
});

test("ICC: validates declared size, tag table and tag offsets before parsing",()=>{
 const profile=buildSrgbProfile();
 assert.equal(IccProfile.parse(profile).space,"RGB ");
 const badSize=Buffer.from(profile);
 badSize.writeUInt32BE(profile.length+1,0);
 assert.throws(()=>IccProfile.parse(badSize),/Tamaño ICC declarado/);
 const badCount=Buffer.from(profile);
 badCount.writeUInt32BE(0xffffffff,128);
 assert.throws(()=>IccProfile.parse(badCount),/Tabla de etiquetas ICC/);
 const badOffset=Buffer.from(profile);
 badOffset.writeUInt32BE(badOffset.length+1,136);
 assert.throws(()=>IccProfile.parse(badOffset),/Etiqueta ICC fuera de los límites/);
 const duplicate=Buffer.from(profile);
 const count=duplicate.readUInt32BE(128);
 assert.ok(count>1);
 duplicate.copy(duplicate,144,132,136);
 assert.throws(()=>IccProfile.parse(duplicate),/Etiqueta ICC duplicada/);
});

test("PDF: margin getters return defensive snapshots",()=>{
 const doc=new PdfDocument({margin:20});
 const margins=doc.margins;
 margins.left=500;
 assert.equal(doc.margins.left,20,"mutating margins getter output must not alter document state");
 const pageMargins=doc.pageMargins;
 pageMargins.right=500;
 assert.equal(doc.pageMargins.right,20,"mutating pageMargins getter output must not alter document state");
 doc.setColumns(2,10);
 const fullPageMargins=doc.pageMargins;
 fullPageMargins.left=500;
 assert.equal(doc.pageMargins.left,20,"the base page margins must also be protected while columns are active");
});

test("PDF: snapshots caller-owned default page-size tuples",()=>{
 const requestedSize=[300,400];
 const doc=new PdfDocument({pageSize:requestedSize});
 assert.equal(doc.pageWidth,300);
 assert.equal(doc.pageHeight,400);
 requestedSize[0]=100;
 requestedSize[1]=100;
 doc.addPage();
 assert.equal(doc.pageWidth,300,"mutating the original tuple must not change subsequent page widths");
 assert.equal(doc.pageHeight,400,"mutating the original tuple must not change subsequent page heights");
});

test("PDF: rejects invalid page dimensions, margins, bleed, dates and column geometry",()=>{
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 assert.throws(()=>new PdfDocument({pageSize:[0,100]}),/Tamaño de página/);
 assert.throws(()=>new PdfDocument({pageSize:[Infinity,100]}),/Tamaño de página/);
 assert.throws(()=>new PdfDocument({pageSize:"A6"}),/Tamaño de página/);
 assert.throws(()=>new PdfDocument({margin:Infinity}),/márgenes.*finito/i);
 assert.throws(()=>new PdfDocument({margin:{top:10,right:-1,bottom:10,left:10}}),/márgenes.*finito/i);
 assert.throws(()=>new PdfDocument({margin:500,pageSize:"A4"}),/área imprimible positiva/);
 assert.throws(()=>new PdfDocument({bleed:-1}),/sangrado/);
 assert.throws(()=>new PdfDocument({date:new Date("invalid")}),/fecha.*no es válida/i);
 const doc=new PdfDocument();
 assert.throws(()=>doc.addPage([NaN,100]),/Tamaño de página/);
 assert.throws(()=>doc.setColumns(0),/número de columnas/);
 assert.throws(()=>doc.setColumns(2,-1),/separación entre columnas/);
 assert.throws(()=>doc.setColumns(100,100),/ancho imprimible positivo/);
 const sectionDoc=new PdfDocument({margin:20,fonts});
 sectionDoc.setColumns(2,10);
 const pageMargins={...sectionDoc.pageMargins};
 const originalWidth=sectionDoc.pageWidth;
 assert.throws(()=>sectionDoc.section({pageSize:"Letter",margin:{top:20,right:-1,bottom:20,left:20}}),/márgenes.*finito/i);
 assert.equal(sectionDoc.pageCount,1,"invalid section margins must not append a page");
 assert.equal(sectionDoc.pageWidth,originalWidth,"invalid section margins must not change page dimensions");
 assert.deepEqual(sectionDoc.pageMargins,pageMargins,"invalid section margins must preserve the page margins");
 assert.throws(()=>sectionDoc.section({pageSize:"Letter",columns:{n:2,gap:-1}}),/separación entre columnas/);
 assert.equal(sectionDoc.pageCount,1,"invalid column geometry must not append a page");
 assert.throws(()=>sectionDoc.section({pageSize:"A6"}),/Tamaño de página/);
 assert.equal(sectionDoc.pageCount,1,"invalid page size must not append a page");
 sectionDoc.rect(24,24,12,12,{fill:"#000000"});
 sectionDoc.section({pageSize:"Letter"});
 assert.equal(sectionDoc.pageCount,2,"a section after existing content must append a page");
 assert.deepEqual(sectionDoc.margins,pageMargins,"a new section after columns must restore full-page margins");
 assert.equal(sectionDoc.pageWidth,612);
 const landscapeDoc=new PdfDocument({landscape:true,fonts});
 assert.ok(landscapeDoc.pageWidth>landscapeDoc.pageHeight,"initial landscape orientation must be active");
 landscapeDoc.section({pageSize:"Letter"});
 assert.equal(landscapeDoc.pageWidth,792,"a section without an orientation override must preserve landscape");
 assert.equal(landscapeDoc.pageHeight,612);
 landscapeDoc.section({pageSize:"Letter",landscape:false});
 assert.equal(landscapeDoc.pageWidth,612,"an explicit portrait override must be honored");
 assert.equal(landscapeDoc.pageHeight,792);
});

test("PDF tables reject invalid row, column and geometry inputs before layout",()=>{
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({fonts});
 const initialY=doc.y, initialPages=doc.pageCount;
 for(const options of [
  {rows:null},
  {rows:[null]},
  {rows:[["a","b"]],columnWidths:[1]},
  {rows:[["a","b"]],columnWidths:[1,0]},
  {rows:[["a","b"]],columnWidths:[1,Number.NaN]},
  {rows:[["a","b"]],width:Infinity},
  {rows:[["a","b"]],width:0},
  {rows:[["a","b"]],x:Infinity},
  {rows:[["a","b"]],fontSize:0},
  {rows:[["a","b"]],padding:-1},
  {rows:[["a","b"]],padding:200}
 ]) {
  assert.throws(()=>doc.table(options),/tabla|tabla|columnas|filas|relleno|fuente|ancho|coordenada/i);
  assert.equal(doc.y,initialY,"invalid table input must not move the cursor");
  assert.equal(doc.pageCount,initialPages,"invalid table input must not add pages");
 }
 doc.table({headers:["A","B"],rows:[["1","2"]],columnWidths:[1,2]});
 assert.ok(doc.y>initialY,"valid table geometry must still render");
});

test("PDF/A: emits versioned XMP identification and an sRGB output intent",()=>{
 for(const [profile,part,version] of [["pdfa-1b",1,"1.4"],["pdfa-2b",2,"1.7"],["pdfa-3b",3,"1.7"]]){
  const pdf=new PdfDocument({profile}).toBuffer().toString("latin1");
  assert.ok(pdf.startsWith("%PDF-"+version));
  assert.match(pdf,/\/OutputIntents\s*\[/);
  assert.match(pdf,/\/S \/GTS_PDFA1/);
  assert.match(pdf,/\/DestOutputProfile \d+ 0 R/);
  assert.match(pdf,new RegExp("<pdfaid:part>"+part+"<\\/pdfaid:part>"));
  assert.match(pdf,/<pdfaid:conformance>B<\/pdfaid:conformance>/);
  assert.match(pdf,/\/Metadata \d+ 0 R/);
 }
});

test("PDF/A-3: embeds associated files with MIME, AFRelationship and EmbeddedFiles name tree",()=>{
 const attachments=[
  {filename:"data.json",data:Buffer.from('{"id":1}',"utf8"),mimeType:"application/json",relationship:"Data",description:"Structured source data",modDate:new Date("2026-12-16T00:00:00Z")},
  {filename:"source-ñ.txt",data:Buffer.from("original source","utf8"),mimeType:"text/plain",relationship:"Source"},
 ];
 const pdf=new PdfDocument({profile:"pdfa-3b",attachments,compress:false,date:new Date("2026-12-16T00:00:00Z")}).toBuffer().toString("latin1");
 assert.ok(pdf.includes("/AF [") && /AF \[\d+ 0 R \d+ 0 R\]/.test(pdf),"Catalog AF must reference both file specifications");
 assert.ok(pdf.includes("/Names << /EmbeddedFiles"),"Catalog Names must expose the EmbeddedFiles name tree");
 assert.ok(pdf.includes("/AFRelationship /Data"));
 assert.ok(pdf.includes("/AFRelationship /Source"));
 assert.ok(pdf.includes("/Subtype /application#2Fjson"));
 assert.ok(pdf.includes("/Subtype /text#2Fplain"));
 assert.ok(pdf.includes("/F (data.json) /UF (data.json)"));
 assert.ok(pdf.includes("/Desc (Structured source data)"));
 assert.ok(/CheckSum <[0-9A-F]{32}>/.test(pdf),"embedded file must carry its MD5 checksum");
 assert.ok(pdf.includes("/ModDate (D:20261216000000+00'00')"),"embedded file must carry a deterministic modification date");
 assert.ok(pdf.includes('{"id":1}'),"uncompressed embedded payload must be preserved byte-for-byte");
});

test("PDF/A-3: enforces an aggregate embedded attachment size limit before copying buffers",()=>{
 const payload=Buffer.alloc(40*1024*1024);
 const attachment={filename:"part.bin",data:payload,mimeType:"application/octet-stream",relationship:"Data"};
 assert.throws(
  ()=>new PdfDocument({profile:"pdfa-3b",attachments:[
   attachment,
   {...attachment,filename:"part-2.bin"},
  ]}),
  /tamaño total de los archivos asociados supera el límite de seguridad de 64 MiB/
 );
 const small=Buffer.from("original");
 const doc=new PdfDocument({profile:"pdfa-3b",attachments:[
  {filename:"small.bin",data:small,mimeType:"application/octet-stream",relationship:"Data"},
 ],compress:false});
 small.fill(0);
 const pdf=doc.toBuffer().toString("latin1");
 assert.ok(pdf.includes("original"));
});

test("PDF/A-3: rejects attachments in other profiles and invalid file specifications",()=>{
 const valid={filename:"data.json",data:Buffer.from("{}"),mimeType:"application/json",relationship:"Data"};
 for(const profile of ["pdf","pdfa-1b","pdfa-2b","pdfx-1a"]){
  assert.throws(()=>new PdfDocument({profile,attachments:[valid]}),/solo están permitidos en PDF\/A-3b/);
 }
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,filename:"../data.json"}]}),/Nombre de archivo asociado/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,filename:"C:secret.json"}]}),/Nombre de archivo asociado/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,filename:"\uD800broken.txt"}]}),/Nombre de archivo asociado/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,filename:"broken\uDC00.txt"}]}),/Nombre de archivo asociado/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,description:"invalid \uD800 text"}]}),/Descripción no válida/);
 assert.doesNotThrow(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,filename:"informe-😀.txt",description:"Archivo adjunto 😀"}]}));
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,mimeType:"application/json; charset=utf-8"}]}),/MIME type no válido/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,relationship:"None"}]}),/AFRelationship no válido/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[valid,{...valid,filename:"DATA.JSON"}]}),/Nombre de archivo asociado duplicado/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,data:"{}"}]}),/debe ser un Buffer/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,filename:"ñ".repeat(126)+".txt"}]}),/255 bytes UTF-8/);
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,description:"x".repeat(4097)}]}),/máximo 4096 bytes UTF-8/);
 assert.doesNotThrow(()=>new PdfDocument({profile:"pdfa-3b",attachments:[{...valid,filename:"ñ".repeat(120)+".txt",description:"Descripción válida"}]}));
 const sparse=[]; sparse.length=1;
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:sparse}),/Archivo asociado 1 ausente.*arreglo disperso/);
 const sparseAfterValid=[valid]; sparseAfterValid.length=2;
 assert.throws(()=>new PdfDocument({profile:"pdfa-3b",attachments:sparseAfterValid}),/Archivo asociado 2 ausente.*arreglo disperso/);
});

test("XMP: rejects XML 1.0 forbidden control characters in metadata text",()=>{
  for(const field of ["title","author","subject","keywords","creator"]){
    assert.throws(
      ()=>new PdfDocument({profile:"pdfa-2b",[field]:"invalid\u0001metadata"}).toBuffer(),
      /metadatos XMP.*XML 1\.0/
    );
  }
  for(const field of ["title","author","subject","keywords","creator"]){
    assert.throws(
      ()=>new PdfDocument({profile:"pdfa-2b",[field]:"isolated\uD800surrogate"}).toBuffer(),
      /metadatos XMP.*XML 1\.0/,
      field+" must reject an unpaired UTF-16 surrogate",
    );
  }
  const safe=new PdfDocument({profile:"pdfa-2b",title:"A&B <valid> 😀"}).toBuffer().toString("utf8");
  assert.match(safe,/A&amp;B &lt;valid&gt; 😀/);
});

test("PDF/X: requires an embedded CMYK ICC profile for all supported revisions",()=>{
 for(const [profile,id] of [["pdfx-1a","PDF/X-1a:2003"],["pdfx-3","PDF/X-3:2003"],["pdfx-4","PDF/X-4"]]){
  // The fixture-generation CI job supplies the real CMYK ICC profile; here
  // the constructor's mandatory-profile gate is tested independently.
  assert.throws(()=>new PdfDocument({profile,outputConditionIdentifier:"FOGRA39"}),/perfil ICC CMYK/);
 }
});

test("ICC: rejects undefined profile class signatures",()=>{
 const valid=Buffer.from(buildSrgbProfile());
 assert.equal(valid.toString("latin1",12,16),"mntr");
 assert.doesNotThrow(()=>IccProfile.parse(valid),"defined monitor profile class is accepted");
 for(const signature of ["????","test","    "]){
  const profile=Buffer.from(valid);
  profile.write(signature,12,"latin1");
  assert.throws(()=>IccProfile.parse(profile),/Clase de perfil ICC no válida o no definida/,"undefined ICC profile class "+JSON.stringify(signature)+" must be rejected");
 }
});
test("ICC: validates the complete header creation dateTimeNumber",()=>{
 const invalid=[
  [0,1,1,0,0,0],
  [2024,0,1,0,0,0],
  [2024,13,1,0,0,0],
  [2024,1,0,0,0,0],
  [2024,1,32,0,0,0],
  [2023,2,29,0,0,0],
  [2024,1,1,24,0,0],
  [2024,1,1,0,60,0],
  [2024,1,1,0,0,60],
  [1900,2,29,0,0,0],
 ];
 for(const date of invalid){
  const profile=Buffer.from(buildSrgbProfile());
  date.forEach((value,index)=>profile.writeUInt16BE(value,24+index*2));
  assert.throws(()=>IccProfile.parse(profile),/dateTimeNumber/,"invalid ICC date "+date.join("/"));
 }
 for(const date of [[2024,2,29,0,0,0],[2000,2,29,23,59,59]]){
  const profile=Buffer.from(buildSrgbProfile());
  date.forEach((value,index)=>profile.writeUInt16BE(value,24+index*2));
  assert.doesNotThrow(()=>IccProfile.parse(profile),date.join("/")+" is a valid Gregorian dateTimeNumber");
 }
});

test("ICC: rejects invalid TRC gamma and non-monotonic transfer curves",()=>{
 const base=Buffer.from(buildSrgbProfile());
 const tag=base.indexOf(Buffer.from("rTRC"),132);
 assert.ok(tag>=132,"sRGB fixture must expose an RGB TRC");
 const offset=base.readUInt32BE(tag+4);
 const type=base.toString("latin1",offset,offset+4);
 const invalid=Buffer.from(base);
 if(type==="curv"){
  const count=invalid.readUInt32BE(offset+8);
  if(count===1) invalid.writeUInt16BE(0,offset+12);
  else if(count>1){
   invalid.writeUInt16BE(65535,offset+12);
   invalid.writeUInt16BE(0,offset+14);
  } else assert.fail("fixture TRC must contain a non-identity curve");
 } else if(type==="para") invalid.writeInt32BE(0,offset+12);
 else assert.fail(`unexpected sRGB TRC type: ${type}`);
 assert.throws(()=>IccProfile.parse(invalid),/Gamma ICC debe ser un valor positivo|Gamma de curva paramétrica ICC debe ser positivo|Curva ICC no monótona/);
});
test("ICC: validates every entry in large sampled TRC tables",()=>{
  const base=Buffer.from(buildSrgbProfile());
  const count=base.readUInt32BE(128);
  let record=-1;
  for(let i=0;i<count;i++){const p=132+i*12;if(base.toString("latin1",p,p+4)==="rTRC"){record=p;break;}}
  assert.ok(record>=132);
  const samples=2049,offset=(base.length+3)&~3,size=12+samples*2;
  const profile=Buffer.alloc(offset+size);
  base.copy(profile);profile.writeUInt32BE(profile.length,0);
  profile.writeUInt32BE(offset,record+4);profile.writeUInt32BE(size,record+8);
  profile.write("curv",offset,"latin1");profile.writeUInt32BE(0,offset+4);
  profile.writeUInt32BE(samples,offset+8);
  for(let i=0;i<samples;i++){
    const value=i===1001?0:Math.round(i*65535/(samples-1));
    profile.writeUInt16BE(value,offset+12+i*2);
  }
  assert.throws(()=>IccProfile.parse(profile),/Curva ICC no monótona/);
});
test("ICC: parsed one-dimensional mft2 CLUT accepts 64 grid points",()=>{
 const profile=IccProfile.parse(buildGrayMft2HighResolutionProfile());
 const xyz=profile.toXyz([0.5],"relative");
 assert.ok(xyz.every(Number.isFinite),"64-point mft2 CLUT must produce finite PCS values");
 assert.ok(Math.abs(xyz[1]-0.184)<0.01,"the 16-bit CLUT midpoint must preserve the encoded Lab lightness");
});
test("ICC: parsed one-dimensional mft1 CLUT accepts 64 grid points",()=>{
 const grid=64,values=[];
 for(let i=0;i<grid;i++) for(let channel=0;channel<3;channel++) values.push(Math.round(i*255/(grid-1)));
 const tag=buildMft1Tag(1,3,grid,values);
 const offset=156,total=offset+tag.length,profile=Buffer.alloc(total);
 profile.writeUInt32BE(total,0);profile[8]=4;profile.write("mntr",12,"latin1");
 profile.write("GRAY",16,"latin1");profile.write("Lab ",20,"latin1");profile.write("acsp",36,"latin1");
 setIccD50Header(profile);profile.writeUInt32BE(1,128);
 profile.write("A2B0",132,"latin1");profile.writeUInt32BE(offset,136);profile.writeUInt32BE(tag.length,140);
 tag.copy(profile,offset);
 const parsed=IccProfile.parse(profile);
 const xyz=parsed.toXyz([0.5],"relative");
 assert.ok(xyz.every(Number.isFinite),"64-point ICC CLUT must produce finite PCS values");
 assert.ok(Math.abs(xyz[1]-0.184)<0.01,"the neutral 50% ramp must retain its expected Lab luminance");
});
test("ICC: two-dimensional CLUT interpolation is bilinear in normalized sample space",()=>{
 const clut=new Clut([2,2],1,new Float32Array([0,1/3,2/3,1]));
 const out=new Float64Array(1);
 clut.eval([0.5,0.5],out);
 assert.ok(Math.abs(out[0]-0.5)<1e-7);
 clut.eval([1,0],out);
 assert.ok(Math.abs(out[0]-2/3)<1e-7);
});

test("ICC: CLUT sample and grid accessors cannot mutate the transform",()=>{
 const inputGrid=[2,2];
 const inputSamples=new Float32Array([0,1/3,2/3,1]);
 const clut=new Clut(inputGrid,1,inputSamples);
 inputGrid[0]=3;
 inputSamples.fill(0);
 const output=new Float64Array(1);
 clut.eval([0.5,0.5],output);
 assert.ok(Math.abs(output[0]-0.5)<1e-7,"constructor snapshots both grid and samples");
 const exposed=clut.data;
 exposed.fill(0);
 clut.eval([0.5,0.5],output);
 assert.ok(Math.abs(output[0]-0.5)<1e-7,"data getter returns a defensive copy");
 assert.deepEqual([...clut.data],[0,Math.fround(1/3),Math.fround(2/3),1]);
 assert.throws(()=>{ clut.grid[0]=3; },TypeError,"grid is immutable");
 assert.deepEqual([...clut.grid],[2,2]);
});
test("ICC: mAB/mBA 16-bit Lab PCS maps a* and b* with the full 256-unit scale",()=>{
 const labToXyz=(L,a,b)=>{
  const fy=(L+16)/116,fx=fy+a/500,fz=fy-b/200;
  const inverse=value=>value**3>216/24389?value**3:(116*value-16)/(24389/27);
  return [inverse(fx)*0.9642,inverse(fy),inverse(fz)*0.8249];
 };
 const expectedXyz=labToXyz(50,64,-64);
 const a2b=IccProfile.parse(buildLabMabProfile(false));
 const actualXyz=a2b.toXyz([0.5,0.75,0.25],"relative");
 expectedXyz.forEach((value,index)=>assert.ok(Math.abs(actualXyz[index]-value)<0.0002,
  "mAB Lab PCS channel "+index+" must decode the 16-bit a*/b* scale correctly"));
 const b2a=IccProfile.parse(buildLabMabProfile(true));
 const actualDevice=b2a.fromXyz(expectedXyz,"relative");
 assert.ok(Math.abs(actualDevice[0]-0.75)<0.001,
  "mBA must encode a*=64 as 0.75 before the CLUT");
});
test("ICC: mAB A2B applies A curves, CLUT, M curves and B curves in order",()=>{
 const profile=IccProfile.parse(buildRgbMabProfile());
 assert.throws(()=>profile.toXyz([0.5,,0.75],"relative"),/Entrada ICC.*componentes finitos/);
 const xyz=profile.toXyz([0.5,0.25,0.75],"relative");
 const pcsScale=65535/32768;
 const expected=[0.5*64/255*pcsScale,0.25*32/255*pcsScale,0.75*96/255*pcsScale];
 assert.ok(xyz.every((value,index)=>Math.abs(value-expected[index])<0.0001),
  "mAB output must preserve the three independently interpolated CLUT channels");
});
test("ICC: mAB/mBA permits individual shared A/B/M curve elements but rejects matrix overlap",()=>{
 const profile=IccProfile.parse(buildSharedCurveMbaProfile());
 assert.throws(()=>profile.fromXyz([0.2,,0.6],"relative"),/PCS XYZ ICC debe contener exactamente tres componentes finitos/);
 const device=profile.fromXyz([0.2,0.4,0.6],"relative");
 assert.ok(device.every((value,index)=>Math.abs(value-[26,51,77,102][index]/255)<0.000001));
 const malformed=buildGrayOutputMbaProfile();
 malformed.writeUInt32BE(32,144+16);
 assert.throws(()=>IccProfile.parse(malformed).fromXyz([0.2,0.4,0.6],"relative"),/Bloques ICC mAB.*solapados/);
});
test("ICC: mBA B2A applies the final A curve to each device output channel",()=>{
 const profileBytes=buildGrayOutputMbaProfile();
 // Extend the last A curve by one encoded gamma sample and its 4-byte padding.
 const extended=Buffer.concat([profileBytes,Buffer.alloc(4)]);
 const tagOffset=144,tagLength=256,lastCurve=tagOffset+240;
 extended.writeUInt32BE(extended.length,0);
 extended.writeUInt32BE(tagLength,140);
 extended.writeUInt32BE(1,lastCurve+8);
 extended.writeUInt16BE(512,lastCurve+12); // gamma 2.0
 const profile=IccProfile.parse(extended);
 const device=profile.fromXyz([0.2,0.4,0.6],"relative");
 assert.equal(device.length,4);
 assert.ok(Math.abs(device[0]-26/255)<1e-6);
 assert.ok(Math.abs(device[1]-51/255)<1e-6);
 assert.ok(Math.abs(device[2]-77/255)<1e-6);
 assert.ok(Math.abs(device[3]-Math.pow(102/255,2))<1e-6,
  "the B2A A curve must be applied after the CLUT to the fourth device channel");
});
test("ICC: mAB/mBA reserved header and CLUT bytes are rejected",()=>{
 const base=buildGrayOutputMbaProfile();
 const malformedHeader=Buffer.from(base);
 malformedHeader.writeUInt16BE(1,144+10);
 assert.throws(()=>IccProfile.parse(malformedHeader).fromXyz([0.2,0.4,0.6],"relative"),/mAB\/mBA contiene bytes reservados/);
 const malformedClut=Buffer.from(base);
 malformedClut[144+152+17]=1;
 assert.throws(()=>IccProfile.parse(malformedClut).fromXyz([0.2,0.4,0.6],"relative"),/CLUT ICC mAB\/mBA contiene bytes reservados/);
 const unsupportedPrecision=Buffer.from(base);
 unsupportedPrecision[144+152+16]=3;
 assert.throws(()=>IccProfile.parse(unsupportedPrecision).fromXyz([0.2,0.4,0.6],"relative"),/CLUT ICC con dimensiones o precisión no soportadas/);
 const invalidGrid=Buffer.from(base);
 invalidGrid[144+152]=1;
 assert.throws(()=>IccProfile.parse(invalidGrid).fromXyz([0.2,0.4,0.6],"relative"),/CLUT ICC con dimensiones o precisión no soportadas/);
 const malformedGrid=Buffer.from(base);
 malformedGrid[144+152+15]=2;
 assert.throws(()=>IccProfile.parse(malformedGrid).fromXyz([0.2,0.4,0.6],"relative"),/dimensiones no utilizadas/);
 const unaligned=Buffer.from(base);
 unaligned.writeUInt32BE(153,144+24);
 assert.throws(()=>IccProfile.parse(unaligned).fromXyz([0.2,0.4,0.6],"relative"),/Offset CLUT.*no alineado/);
 const overlap=Buffer.from(base);
 overlap.writeUInt32BE(32,144+16);
 assert.throws(()=>IccProfile.parse(overlap).fromXyz([0.2,0.4,0.6],"relative"),/Bloques ICC mAB\/mBA solapados/);
 const missingClut=Buffer.from(base);
 missingClut.writeUInt32BE(0,144+24);
 assert.throws(()=>IccProfile.parse(missingClut).fromXyz([0.2,0.4,0.6],"relative"),/sin CLUT requiere el mismo número de canales/);
 const clutOutsideTag=Buffer.from(base);
 clutOutsideTag.writeUInt32BE(248,144+24);
 assert.throws(()=>IccProfile.parse(clutOutsideTag).fromXyz([0.2,0.4,0.6],"relative"),/CLUT ICC fuera de los límites del tag/);
 const curveOutsideTag=Buffer.from(base);
 curveOutsideTag.writeUInt32BE(244,144+12);
 assert.throws(()=>IccProfile.parse(curveOutsideTag).fromXyz([0.2,0.4,0.6],"relative"),/Offset de curva ICC fuera de los límites del tag/);
});
test("ICC: mAB/mBA tag signatures must match the transform direction even when channel counts match",()=>{
 const build=(direction)=>{
  const type=direction==="A2B"?"mBA ":"mAB ";
  const name=direction==="A2B"?"A2B0":"B2A0";
  const tag=Buffer.alloc(32);tag.write(type,0,"latin1");tag[8]=3;tag[9]=3;
  const offset=144,total=offset+tag.length,profile=Buffer.alloc(total);
  profile.writeUInt32BE(total,0);profile[8]=4;profile.write("mntr",12,"latin1");
  profile.write("RGB ",16,"latin1");profile.write("XYZ ",20,"latin1");profile.write("acsp",36,"latin1");
  setIccD50Header(profile);profile.writeUInt32BE(1,128);
  profile.write(name,132,"latin1");profile.writeUInt32BE(offset,136);profile.writeUInt32BE(tag.length,140);
  tag.copy(profile,offset);return profile;
 };
 const a2b=IccProfile.parse(build("A2B"));
 assert.throws(()=>a2b.toXyz([0.2,0.4,0.6],"relative"),/Etiqueta LUT ICC A2B0 debe usar mAB/);
 const b2a=IccProfile.parse(build("B2A"));
 assert.throws(()=>b2a.fromXyz([0.2,0.4,0.6],"relative"),/Etiqueta LUT ICC B2A0 debe usar mBA/);
});
test("ICC: mBA applies its matrix processing element with a Lab PCS",()=>{
 const build=(matrixScale)=>{
  const profileBytes=buildGrayOutputMbaProfile();
  profileBytes.write("Lab ",20,"latin1");
  profileBytes.writeInt32BE(matrixScale*65536,144+68);
  // Make the CLUT's first output channel depend on its first (L*) input.
  // The two halves of the 2x2x2 grid represent low/high values of that axis.
  for(let node=0;node<8;node++) profileBytes[144+172+node*4]=node>=4?255:0;
  return IccProfile.parse(profileBytes);
 };
 const identity=build(1).fromXyz([0.2,0.4,0.6],"relative");
 const doubled=build(2).fromXyz([0.2,0.4,0.6],"relative");
 assert.ok(identity[0]>0.5&&identity[0]<1,
  "the identity matrix should preserve the encoded Lab lightness before CLUT evaluation");
 assert.equal(doubled[0],1,
  "the non-identity mBA matrix must be applied to the Lab PCS before CLUT evaluation");
 assert.ok(doubled.slice(1).every(Number.isFinite),
  "the remaining CMYK output channels must stay finite");
});
test("ICC: mBA output matrix and M curves use PCS channel counts for CMYK",()=>{
 const profile=IccProfile.parse(buildGrayOutputMbaProfile());
 const device=profile.fromXyz([0.2,0.4,0.6],"relative");
 assert.ok(device.every((value,index)=>Math.abs(value-[26,51,77,102][index]/255)<0.000001));
});
test("ICC: mft2 PCS XYZ applies its matrix before input curves",()=>{
 const profile=IccProfile.parse(buildGrayXyzMft2Profile());
 const device=profile.fromXyz([0.2,0.4,0.6],"relative");
 assert.ok(Math.abs(device[0]-0.2)<0.0001);
});
test("ICC: present A2B/B2A LUTs with unsupported types cannot silently fall back",()=>{
 const withUnsupportedTag=(signature,inCh,outCh)=>{
  const profile=buildGrayLutProfile();
  const extended=Buffer.alloc(profile.length+24);
  profile.copy(extended,0,0,132);
  extended.writeUInt32BE(profile.readUInt32BE(128)+1,128);
  profile.copy(extended,132,132,156);
  extended.writeUInt32BE(profile.readUInt32BE(136)+12,136);
  extended.writeUInt32BE(profile.readUInt32BE(148)+12,148);
  profile.copy(extended,168,156);
  const offset=profile.length+12;
  extended.write(signature,156,"latin1");
  extended.writeUInt32BE(offset,160);extended.writeUInt32BE(12,164);
  extended.writeUInt32BE(extended.length,0);
  extended.write("zzzz",offset,"latin1");extended[offset+8]=inCh;extended[offset+9]=outCh;
  return extended;
 };
 const a2b=IccProfile.parse(withUnsupportedTag("A2B1",1,3));
 assert.throws(()=>a2b.toXyz([0.5],"relative"),/Tipo de LUT ICC no soportado en A2B1: zzzz/);
 const b2a=IccProfile.parse(withUnsupportedTag("B2A1",3,1));
 assert.throws(()=>b2a.fromXyz([0.2,0.3,0.4],"relative"),/Tipo de LUT ICC no soportado en B2A1: zzzz/);
});
test("ICC: grayscale mft1 profiles interpolate one-channel A2B and B2A CLUTs",()=>{
 const gray=IccProfile.parse(buildGrayLutProfile());
 assert.equal(gray.space,"GRAY");
 assert.equal(gray.channels,1);
 const xyz=gray.toXyz([0.5],"relative");
 assert.ok(xyz.every(Number.isFinite));
 assert.ok(Math.abs(xyz[1]-0.184)<0.01);
 const grayValue=gray.fromXyz(xyz,"relative");
 assert.ok(Math.abs(grayValue[0]-0.5)<0.02);
 const transform=new ColorTransform(gray,gray,{blackPointCompensation:false});
 assert.ok(Math.abs(transform.convertColor([0.37])[0]-0.37)<0.02);
 const bytes=transform.convertBytes(new Uint8Array([0,64,128,192,255]));
 assert.ok(Math.abs(bytes[2]-128)<=3);
 assert.ok(Math.abs(bytes[4]-255)<=3);
});
test("ICC Gray: Lab PCS uses normalized L* as the achromatic connection channel",()=>{
 const white=[0.9,1.1,0.75], profile=Buffer.from(buildGrayProfile(white));
 profile.write("Lab ",20,"latin1");
 const gray=IccProfile.parse(profile);
 const xyz=gray.toXyz([0.5],"relative");
 assert.ok(Math.abs(xyz[1]-0.1841865)<0.00002, "L*=50 maps to the expected D50 PCS XYZ luminance");
 assert.ok(Math.abs(xyz[0]/xyz[1]-0.9642)<0.00002 && Math.abs(xyz[2]/xyz[1]-0.8249)<0.00002,
  "Lab neutral axis uses the PCS D50 white chromaticity");
 assert.ok(Math.abs(gray.fromXyz(xyz,"relative")[0]-0.5)<0.00002);
 const absolute=gray.toXyz([0.5],"absolute");
 assert.ok(absolute.every((value,index)=>Math.abs(value-white[index]*xyz[1])<0.00003));
 assert.ok(Math.abs(gray.fromXyz(absolute,"absolute")[0]-0.5)<0.00002);
});
test("ICC: grayscale transforms honor the profile media white point",()=>{
 const white=[0.9,1.1,0.75];
 const gray=IccProfile.parse(buildGrayProfile(white));
 assert.equal(gray.space,"GRAY");
 assert.equal(gray.channels,1);
 const d50=[0.9642,1,0.8249];
 const xyz=gray.toXyz([0.5],"relative");
 assert.ok(xyz.every((value,index)=>Math.abs(value-d50[index]*0.5)<0.00002),
  "grayTRC maps to the achromatic PCS channel and uses the PCS D50 white");
 assert.ok(Math.abs(gray.fromXyz(xyz,"relative")[0]-0.5)<0.00002);
 const absolute=gray.toXyz([0.5],"absolute");
 assert.ok(absolute.every((value,index)=>Math.abs(value-white[index]*0.5)<0.00002),
  "the media white point is applied only for ICC-absolute colorimetry");
 assert.ok(Math.abs(gray.fromXyz(absolute,"absolute")[0]-0.5)<0.00002);
 const transform=new ColorTransform(gray,gray,{blackPointCompensation:false});
 assert.ok(Math.abs(transform.convertColor([0.37])[0]-0.37)<0.002);
 const bytes=transform.convertBytes(new Uint8Array([0,64,128,255]));
 assert.deepEqual(Array.from(bytes),[0,64,128,255]);
 assert.throws(()=>transform.convertColor([]),/se esperaban 1 componentes/);
 const malformed=buildGrayProfile();
 malformed.write("BAD ",172,"latin1");
 assert.throws(()=>IccProfile.parse(malformed),/wtpt debe contener un valor XYZ válido/);
 const reserved=buildGrayProfile();
 reserved.writeUInt32BE(1,176);
 assert.throws(()=>IccProfile.parse(reserved),/wtpt contiene bytes reservados/);
});
test("ICC: independently parsed byte-identical profiles preserve exact device samples",()=>{
 const bytes=buildSrgbProfile();
 const source=IccProfile.parse(bytes);
 const destination=IccProfile.parse(Buffer.from(bytes));
 assert.notEqual(source,destination,"the fixture must use two independently parsed profile objects");
 assert.equal(source.isByteIdenticalTo(destination),true,"independently parsed profiles must compare their private ICC snapshots byte for byte");
 const different=Buffer.from(bytes); different[48]^=1;
 const exposed=source.buf;
 bytes.fill(0);
 exposed.fill(0);
 assert.equal(source.isByteIdenticalTo(destination),true,
  "identity comparison must use immutable profile snapshots after caller and getter buffers are mutated");
 assert.equal(source.isByteIdenticalTo(null),false,"non-profile runtime values must be rejected without throwing");
 const forged=Object.create(IccProfile.prototype);
 assert.equal(source.isByteIdenticalTo(forged),false,"prototype-forged profiles without an ICC snapshot must be rejected");
 assert.equal(IccProfile.prototype.isByteIdenticalTo.call(forged,source),false,
  "a forged receiver must not cause a runtime exception");
 assert.equal(source.isByteIdenticalTo(IccProfile.parse(different)),false,"different ICC bytes must not take the identity path");
 const samples=new Uint8Array([
  0,0,0, 1,2,3, 16,32,64, 32,64,128,
  64,128,192, 127,128,129, 200,100,50, 254,253,252, 255,255,255,
 ]);
 const transform=new ColorTransform(source,destination,{
  intent:"relative",blackPointCompensation:true,
 });
 assert.deepEqual(transform.convertColor([0.13,0.42,0.87]),[0.13,0.42,0.87],
  "a byte-identical source and destination profile must be an exact identity for continuous samples");
 assert.deepEqual(transform.convertBytes(samples),samples,
  "a byte-identical source and destination profile must preserve every 8-bit device sample without CLUT interpolation");
});
test("ICC: color transforms reject malformed component vectors and pixel buffers",()=>{
 const profile=IccProfile.parse(buildSrgbProfile());
 const transform=new ColorTransform(profile,profile,{blackPointCompensation:false});
 assert.throws(()=>transform.convertColor([0.5,0.5]),/se esperaban 3 componentes/);
 assert.throws(()=>transform.convertColor([0.5,Number.NaN,0.5]),/componentes finitos/);
 assert.throws(()=>transform.convertColor([0.5,1.01,0.5]),/intervalo \[0,1\]/);
 assert.deepEqual(transform.convertColor([0,0,0]),[0,0,0]);
 assert.throws(()=>transform.convertBytes(new Uint8Array([0,128])),/longitud debe ser múltiplo de 3 canales/);
 assert.equal(transform.convertBytes(new Uint8Array([0,128,255])).length,3);
});
test("ICC: validates rendering intents and direct PCS/device vectors at runtime",()=>{
 const profile=IccProfile.parse(buildSrgbProfile());
 assert.throws(()=>new ColorTransform(profile,profile,{intent:"invalid"}),/Intención de renderizado ICC no válida/);
 assert.throws(()=>new ColorTransform(profile,profile,{blackPointCompensation:"yes"}),/blackPointCompensation debe ser booleano/);
 assert.throws(()=>new ColorTransform(profile,profile,null),/Opciones de transformación ICC no válidas/);
 assert.throws(()=>profile.toXyz([0.5,0.5],"relative"),/se esperaban 3 componentes/);
 assert.throws(()=>profile.toXyz([0.5,NaN,0.5],"relative"),/componentes finitos/);
 assert.throws(()=>profile.toXyz([0.5,1.01,0.5],"relative"),/en \[0,1\]/);
 assert.throws(()=>profile.toXyz([0.5,0.5,0.5],"bogus"),/Intención de renderizado ICC no válida/);
 assert.throws(()=>profile.fromXyz([0.2,0.3],"relative"),/exactamente tres componentes finitos/);
 assert.throws(()=>profile.fromXyz([0.2,Infinity,0.3],"relative"),/exactamente tres componentes finitos/);
 assert.throws(()=>profile.fromXyz([0.2,0.3,0.4],"bogus"),/Intención de renderizado ICC no válida/);
 assert.ok(profile.toXyz([0.2,0.4,0.6],"relative").every(Number.isFinite));
});

test("ICC: absolute colorimetric intent scales PCS by source and destination media white points",()=>{
 const base=buildSrgbProfile();
 const sourceWhite=[0.9,1.0,0.72], destinationWhite=[0.82,1.0,0.91];
 const source=IccProfile.parse(setIccMediaWhitePoint(base,sourceWhite));
 const destination=IccProfile.parse(setIccMediaWhitePoint(base,destinationWhite));
 const sourceWhiteActual=source.mediaWhitePointXYZ(), destinationWhiteActual=destination.mediaWhitePointXYZ();
 const input=[0.22,0.47,0.81];
 const relative=new ColorTransform(source,destination,{intent:"relative",blackPointCompensation:false}).convertColor(input);
 const absoluteTransform=new ColorTransform(source,destination,{intent:"absolute",blackPointCompensation:false});
 const absolute=absoluteTransform.convertColor(input);
 const relativePcs=source.toXyz(input,"relative"), d50=[0.9642,1,0.8249];
 const absolutePcs=relativePcs.map((value,index)=>value*sourceWhiteActual[index]/d50[index]);
 const destinationRelative=absolutePcs.map((value,index)=>value*d50[index]/destinationWhiteActual[index]);
 const expected=destination.fromXyz(destinationRelative,"relative");
 assert.ok(absolute.every((value,index)=>Math.abs(value-expected[index])<0.002));
 assert.ok(absolute.some((value,index)=>Math.abs(value-relative[index])>1e-4));
 const sourceAbsolute=source.toXyz(input,"absolute");
 assert.ok(sourceAbsolute.every((value,index)=>Math.abs(value-absolutePcs[index])<1e-9));
 const directDestination=destination.fromXyz(sourceAbsolute,"absolute");
 assert.ok(directDestination.every((value,index)=>Math.abs(value-absolute[index])<0.002));
});
test("ICC: absolute colorimetric intent requires valid media white points and excludes BPC",()=>{
 const base=buildSrgbProfile(), input=[0.3,0.4,0.5];
 const missing=Buffer.from(base), count=missing.readUInt32BE(128);
 let record=-1;
 for(let index=0;index<count;index++){const p=132+index*12;if(missing.toString("latin1",p,p+4)==="wtpt"){record=p;break;}}
 assert.ok(record>=132);
 missing.write("zzzz",record,"latin1");
 assert.throws(()=>IccProfile.parse(missing),/RGB con matriz\/TRC requiere la etiqueta obligatoria wtpt/);
 const valid=IccProfile.parse(base);
 assert.throws(()=>new ColorTransform(valid,valid,{intent:"absolute",blackPointCompensation:true}),/no admite compensación de punto negro/);
 const invalidWhite=setIccMediaWhitePoint(base,[0,-1,0.8]);
 assert.throws(()=>IccProfile.parse(invalidWhite),/wtpt debe contener valores XYZ positivos y finitos/);
});
test("ICC v2: mediaBlackPointTag is validated, cached defensively and used as the BPC black point",()=>{
 const bytes=buildMinimalPdfxOutputProfile(2,true), profile=IccProfile.parse(bytes);
 const expected=[0.012,0.014,0.011].map(value=>Math.round(value*65536)/65536);
 const first=profile.mediaBlackPointXYZ();
 assert.deepEqual(first,expected);
 first[0]=0.9;
 assert.deepEqual(profile.mediaBlackPointXYZ(),expected,"callers cannot mutate the cached ICC media black point");
 const transform=new ColorTransform(IccProfile.parse(buildSrgbProfile()),profile,{intent:"relative",blackPointCompensation:true});
 const relativeBlack=transform.blackOf(profile,"relative");
 assert.ok(Math.abs(relativeBlack[0]/relativeBlack[1]-0.9642)<0.0001 &&
  Math.abs(relativeBlack[2]/relativeBlack[1]-0.8249)<0.0001,
  "the v2 media black point must be neutralized on the D50 PCS axis before BPC");
 const noTagProfile=IccProfile.parse(buildMinimalPdfxOutputProfile(2));
 assert.deepEqual(transform.blackOf(profile,"perceptual"),transform.blackOf(noTagProfile,"perceptual"),
  "perceptual BPC derives its black point from the perceptual transform, not legacy bkpt");
 assert.deepEqual(transform.blackOf(IccProfile.parse(buildSrgbProfile()),"relative"),[0,0,0],
  "profiles without bkpt must derive their black point from the device black");
 const v4Lut=IccProfile.parse(buildMinimalPdfxOutputProfile(4));
 const v4PerceptualBlack=transform.blackOf(v4Lut,"perceptual");
 assert.ok(v4PerceptualBlack[1]>0 && v4PerceptualBlack[1]<0.01,
  "ICC v4 LUT profiles must use the perceptual reference medium black, not a device-black estimate");
 const v4MatrixBytes=Buffer.from(buildSrgbProfile());v4MatrixBytes[8]=4;v4MatrixBytes[9]=0x30;
 assert.deepEqual(transform.blackOf(IccProfile.parse(v4MatrixBytes),"saturation"),[0,0,0],
  "ICC v4 matrix/TRC profiles share their relative colorimetric black for saturation");
 assert.equal(transform.convertColor([0.2,0.3,0.4]).length,4);
 assert.equal(IccProfile.parse(buildMinimalPdfxOutputProfile(2)).mediaBlackPointXYZ(),null,
  "a v2 profile without the optional legacy tag must report no stored media black point");
 assert.equal(IccProfile.parse(buildMinimalPdfxOutputProfile(4,true)).mediaBlackPointXYZ(),null,
  "even a v4 profile carrying a legacy bkpt tag must not consume it");
 const truncated=Buffer.from(bytes);
 const bkptEntry=132+(truncated.readUInt32BE(128)-1)*12;
 truncated.writeUInt32BE(12,bkptEntry+8);
 assert.throws(()=>IccProfile.parse(truncated).mediaBlackPointXYZ(),/bkpt debe contener un valor XYZ válido/);
 const badType=Buffer.from(bytes);badType.write("BAD ",iccTagOffset(bytes,"bkpt"),"latin1");
 assert.throws(()=>IccProfile.parse(badType).mediaBlackPointXYZ(),/bkpt debe contener un valor XYZ válido/);
 const badReserved=Buffer.from(bytes);badReserved.writeUInt32BE(1,iccTagOffset(bytes,"bkpt")+4);
 assert.throws(()=>IccProfile.parse(badReserved).mediaBlackPointXYZ(),/bkpt contiene bytes reservados/);
 const negative=Buffer.from(bytes);negative.writeInt32BE(-1,iccTagOffset(bytes,"bkpt")+8);
 assert.throws(()=>IccProfile.parse(negative).mediaBlackPointXYZ(),/bkpt debe contener valores XYZ finitos y no negativos/);
});

test("ICC: color transform snapshots mutable caller options",()=>{
 const profile=IccProfile.parse(buildSrgbProfile());
 const options={intent:"relative",blackPointCompensation:false};
 const transform=new ColorTransform(profile,profile,options);
 const before=transform.convertColor([0.2,0.4,0.6]);
 options.intent="not-a-rendering-intent";
 options.blackPointCompensation=true;
 assert.deepEqual(transform.convertColor([0.2,0.4,0.6]),before,
  "mutating the caller's options must not alter a prepared transform");
});

test("ICC: rejects non-zero reserved bytes in XYZ tags",()=>{
 const base=Buffer.from(buildSrgbProfile());
 const tag=base.indexOf(Buffer.from("rXYZ"),132);
 assert.ok(tag>=132);
 const offset=base.readUInt32BE(tag+4);
 const malformed=Buffer.from(base);
 malformed.writeUInt32BE(1,offset+4);
 assert.throws(()=>IccProfile.parse(malformed),/Etiqueta ICC rXYZ contiene bytes reservados distintos de cero/);
});
test("ICC: parametric curve output is clipped to the normalized range",()=>{
 const base=Buffer.from(buildSrgbProfile());
 const count=base.readUInt32BE(128);
 let record=-1;
 for(let i=0;i<count;i++){const p=132+i*12;if(base.toString("latin1",p,p+4)==="rTRC"){record=p;break;}}
 assert.ok(record>=132);
 const offset=(base.length+3)&~3;
 const profile=Buffer.alloc(offset+28);
 base.copy(profile);
 profile.writeUInt32BE(profile.length,0);
 profile.writeUInt32BE(offset,record+4);
 profile.writeUInt32BE(28,record+8);
 profile.write("para",offset,"latin1");
 profile.writeUInt32BE(0,offset+4);
 profile.writeUInt16BE(2,offset+8);
 profile.writeUInt16BE(0,offset+10);
 // Function type 2: y = x^g + c. Its endpoint exceeds 1 and must clip.
 profile.writeInt32BE(65536,offset+12);
 profile.writeInt32BE(65536,offset+16);
 profile.writeInt32BE(0,offset+20);
 profile.writeInt32BE(32768,offset+24);
 assert.doesNotThrow(()=>IccProfile.parse(profile));
});
test("ICC: rejects undefined parametric curve parameter domains",()=>{
 const makeProfile=(type,params)=>{
  const base=Buffer.from(buildSrgbProfile());
  const count=base.readUInt32BE(128);
  let record=-1;
  for(let i=0;i<count;i++){const p=132+i*12;if(base.toString("latin1",p,p+4)==="rTRC"){record=p;break;}}
  assert.ok(record>=132);
  const offset=(base.length+3)&~3;
  const profile=Buffer.alloc(offset+12+params.length*4);
  base.copy(profile);profile.writeUInt32BE(profile.length,0);
  profile.writeUInt32BE(offset,record+4);profile.writeUInt32BE(12+params.length*4,record+8);
  profile.write("para",offset,"latin1");profile.writeUInt32BE(0,offset+4);
  profile.writeUInt16BE(type,offset+8);profile.writeUInt16BE(0,offset+10);
  params.forEach((value,index)=>profile.writeInt32BE(Math.round(value*65536),offset+12+index*4));
  return profile;
 };
 assert.throws(()=>IccProfile.parse(makeProfile(1,[1,0,0])),/parámetro a.*positivo/i);
 assert.throws(()=>IccProfile.parse(makeProfile(1,[1,-1,1])),/parámetro a.*positivo/i);
 assert.throws(()=>IccProfile.parse(makeProfile(3,[1,1,0,1,-0.1])),/umbral d.*indefinida/i);
 assert.throws(()=>IccProfile.parse(makeProfile(3,[1,1,-0.1,-0.01,0.5])),/pendiente c.*no negativa/i);
 assert.throws(()=>IccProfile.parse(makeProfile(4,[1,1,0,-0.01,0.5,0,0])),/pendiente c.*no negativa/i);
 // A sharp upper branch can recover before the next 1/1024 sample, hiding
 // the downward discontinuity at d from the generic sampled monotonicity test.
 assert.throws(()=>IccProfile.parse(makeProfile(3,[1,1000,-500,1,0.5002])),/no monótona en el umbral d/i);
 assert.throws(()=>IccProfile.parse(makeProfile(4,[1,1000,-500,1,0.5002,0,0])),/no monótona en el umbral d/i);
 assert.doesNotThrow(()=>IccProfile.parse(makeProfile(3,[1,1,0,1,0])));
 assert.doesNotThrow(()=>IccProfile.parse(makeProfile(4,[1,1,0,0,0.5,0,0])));
});
test("ICC: parametric curve reserved uint16 field must be zero",()=>{
 const base=Buffer.from(buildSrgbProfile());
 const count=base.readUInt32BE(128);
 let record=-1;
 for(let i=0;i<count;i++){const p=132+i*12;if(base.toString("latin1",p,p+4)==="rTRC"){record=p;break;}}
 assert.ok(record>=132);
 const offset=(base.length+3)&~3;
 const profile=Buffer.alloc(offset+16);
 base.copy(profile);
 profile.writeUInt32BE(profile.length,0);
 profile.writeUInt32BE(offset,record+4);
 profile.writeUInt32BE(16,record+8);
 profile.write("para",offset,"latin1");
 profile.writeUInt32BE(0,offset+4);
 profile.writeUInt16BE(0,offset+8);
 profile.writeUInt16BE(0,offset+10);
 profile.writeInt32BE(65536,offset+12);
 assert.doesNotThrow(()=>IccProfile.parse(profile));
 const malformed=Buffer.from(profile);
 malformed.writeUInt16BE(1,offset+10);
 assert.throws(()=>IccProfile.parse(malformed),/Curva paramétrica ICC contiene bytes reservados distintos de cero/);
});
test("ICC: rejects non-zero reserved bytes in curve tags",()=>{
 const base=Buffer.from(buildSrgbProfile());
 const tag=base.indexOf(Buffer.from("rTRC"),132);
 assert.ok(tag>=132);
 const offset=base.readUInt32BE(tag+4);
 const malformed=Buffer.from(base);
 malformed.writeUInt32BE(1,offset+4);
 assert.throws(()=>IccProfile.parse(malformed),/Etiqueta ICC (?:curv|para) contiene bytes reservados distintos de cero/);
});
test("ICC: curve parsing respects tag boundaries and rejects hostile curve counts",()=>{
 const base=buildSrgbProfile();
 const tag=base.indexOf(Buffer.from("rTRC"),132);
 assert.ok(tag>=132);
 const short=Buffer.from(base);
 short.writeUInt32BE(4,tag+8);
 assert.throws(()=>IccProfile.parse(short),/Curva ICC truncada/);
 const huge=Buffer.from(base);
 const offset=huge.readUInt32BE(tag+4);
 huge.writeUInt32BE(0xffffffff,offset+8);
 assert.throws(()=>IccProfile.parse(huge),/Tabla de curva ICC supera el límite de seguridad/);
 // The table is fully present in the file: this exercises the decoded-memory
 // cap, not merely the existing tag-boundary check.
 const samples=1_000_001,largeOffset=(base.length+3)&~3,size=12+samples*2;
 const large=Buffer.alloc(largeOffset+size);
 base.copy(large);
 large.writeUInt32BE(large.length,0);
 large.writeUInt32BE(largeOffset,tag+4);
 large.writeUInt32BE(size,tag+8);
 large.write("curv",largeOffset,"latin1");
 large.writeUInt32BE(0,largeOffset+4);
 large.writeUInt32BE(samples,largeOffset+8);
 assert.throws(()=>IccProfile.parse(large),/Tabla de curva ICC supera el límite de seguridad/);
});


test("DOCX: renders every committed real-world regression fixture",()=>{
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const fixtures=[
  "pruebas/anclados.docx",
  "pruebas/columnas.docx",
  "pruebas/cuadros_tablas.docx",
  "pruebas/imagenes_omitidas.docx",
  "pruebas/prueba.docx",
  "pruebas/realista.docx",
  "pruebas/tabulaciones.docx",
  "ejemplos/prueba.docx"
 ];
 for(const path of fixtures){
  const input=readFileSync(path);
  const model=readDocx(input);
  assert.ok(model.sections.length>0,path+": missing document sections");
  assert.ok(model.blocks.length>0,path+": no document blocks were parsed");
  const doc=new PdfDocument({title:model.title??path,author:model.author,fonts});
  renderDocx(doc,model);
  const pdf=doc.toBuffer();
  assert.ok(pdf.subarray(0,8).toString("latin1").startsWith("%PDF-"),path+": invalid PDF header");
  assert.ok(pdf.toString("latin1").includes("/Type /Page"),path+": no PDF page objects");
  assert.ok(pdf.length>500,path+": unexpectedly small PDF output");
 }
});


test("DOCX: nextColumn section break advances within the current page",()=>{
 const xml='<w:document><w:body><w:p><w:pPr><w:sectPr><w:cols w:num="2" w:space="360"/></w:sectPr></w:pPr><w:r><w:t>Primera columna</w:t></w:r></w:p><w:p><w:pPr><w:sectPr><w:type w:val="nextColumn"/><w:cols w:num="2" w:space="360"/></w:sectPr></w:pPr><w:r><w:t>Segunda columna</w:t></w:r></w:p></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 assert.ok(model.sections.length>=2);
 assert.equal(model.sections[1].type,"nextColumn");
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[595.3,841.9],margin:72,fonts});
 renderDocx(doc,model);
 assert.equal(doc.pageCount,1,"nextColumn must not force a new page");
});


test("DOCX: oddPage and evenPage section breaks honor page parity",()=>{
 const renderAt=(kind)=>{
  const xml='<w:document><w:body><w:p><w:r><w:t>Contenido previo</w:t></w:r><w:pPr><w:sectPr/></w:pPr></w:p><w:p><w:pPr><w:sectPr><w:type w:val="'+kind+'"/></w:sectPr></w:pPr><w:r><w:t>Inicio sección</w:t></w:r></w:p></w:body></w:document>';
  const model=readDocx(zipPackage([["word/document.xml",xml]]));
  const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
  const doc=new PdfDocument({fonts});
  renderDocx(doc,model);
  return doc.pageCount;
 };
 assert.equal(renderAt("oddPage"),3,"oddPage from page 1 must skip page 2");
 assert.equal(renderAt("evenPage"),2,"evenPage from page 1 must start on page 2");
});


test("DOCX: loads section-specific headers and footers and inherits omitted references",()=>{
 const p1='<w:p><w:r><w:t>Encabezado A</w:t></w:r></w:p>';
 const p2='<w:p><w:r><w:t>Encabezado B</w:t></w:r></w:p>';
 const f1='<w:p><w:r><w:t>Pie A</w:t></w:r></w:p>';
 const documentXml='<w:document><w:body>'+
  '<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/><w:footerReference w:type="default" r:id="rIdF1"/></w:sectPr></w:pPr><w:r><w:t>Sección A</w:t></w:r></w:p>'+
  '<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rIdH2"/></w:sectPr></w:pPr><w:r><w:t>Sección B</w:t></w:r></w:p>'+
  '<w:sectPr/></w:body></w:document>';
 const rels='<Relationships>'+
  '<Relationship Id="rIdH1" Target="header1.xml" Type="header"/>'+
  '<Relationship Id="rIdH2" Target="header2.xml" Type="header"/>'+
  '<Relationship Id="rIdF1" Target="footer1.xml" Type="footer"/>'+
  '</Relationships>';
 const model=readDocx(zipPackage([
  ["word/document.xml",documentXml],["word/_rels/document.xml.rels",rels],
  ["word/header1.xml","<w:hdr>"+p1+"</w:hdr>"],
  ["word/header2.xml","<w:hdr>"+p2+"</w:hdr>"],
  ["word/footer1.xml","<w:ftr>"+f1+"</w:ftr>"]
 ]));
 assert.equal(model.sections.length,3);
 const textOfBlocks=(blocks)=>blocks.filter(b=>b.t==="p").flatMap(b=>b.spans.map(x=>x.text)).join("");
 assert.equal(textOfBlocks(model.sections[0].headerBlocks),"Encabezado A");
 assert.equal(textOfBlocks(model.sections[1].headerBlocks),"Encabezado B");
 assert.equal(textOfBlocks(model.sections[2].headerBlocks),"Encabezado B","missing header reference must inherit previous section");
 assert.equal(textOfBlocks(model.sections[0].footerBlocks),"Pie A");
 assert.equal(textOfBlocks(model.sections[1].footerBlocks),"Pie A","missing footer reference must inherit previous section");
 assert.equal(model.header.length,1);
 assert.equal(model.footer.length,1);
});


test("DOCX: parses first-page and even-page header/footer variants",()=>{
 const para=(text)=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const sect='<w:sectPr><w:titlePg/>'+
  '<w:headerReference w:type="default" r:id="rH"/><w:headerReference w:type="first" r:id="rHF"/><w:headerReference w:type="even" r:id="rHE"/>'+
  '<w:footerReference w:type="default" r:id="rF"/><w:footerReference w:type="first" r:id="rFF"/><w:footerReference w:type="even" r:id="rFE"/></w:sectPr>';
 const rels='<Relationships>'+
  '<Relationship Id="rH" Target="header.xml" Type="header"/><Relationship Id="rHF" Target="header-first.xml" Type="header"/><Relationship Id="rHE" Target="header-even.xml" Type="header"/>'+
  '<Relationship Id="rF" Target="footer.xml" Type="footer"/><Relationship Id="rFF" Target="footer-first.xml" Type="footer"/><Relationship Id="rFE" Target="footer-even.xml" Type="footer"/>'+
  '</Relationships>';
 const model=readDocx(zipPackage([
  ["word/document.xml",'<w:document><w:body>'+para("Body")+'<w:p><w:pPr>'+sect+'</w:pPr></w:p></w:body></w:document>'],
  ["word/_rels/document.xml.rels",rels],["word/settings.xml",'<w:settings><w:evenAndOddHeaders/></w:settings>'],
  ["word/header.xml",'<w:hdr>'+para("Header default")+'</w:hdr>'],
  ["word/header-first.xml",'<w:hdr>'+para("Header first")+'</w:hdr>'],
  ["word/header-even.xml",'<w:hdr>'+para("Header even")+'</w:hdr>'],
  ["word/footer.xml",'<w:ftr>'+para("Footer default")+'</w:ftr>'],
  ["word/footer-first.xml",'<w:ftr>'+para("Footer first")+'</w:ftr>'],
  ["word/footer-even.xml",'<w:ftr>'+para("Footer even")+'</w:ftr>']
 ]));
 const section=model.sections[0];
 const content=(blocks)=>blocks.flatMap(b=>b.spans??[]).map(x=>x.text).join("");
 assert.equal(model.evenAndOddHeaders,true);
 assert.equal(section.titlePg,true);
 assert.equal(content(section.headerBlocks),"Header default");
 assert.equal(content(section.headerFirstBlocks),"Header first");
 assert.equal(content(section.headerEvenBlocks),"Header even");
 assert.equal(content(section.footerBlocks),"Footer default");
 assert.equal(content(section.footerFirstBlocks),"Footer first");
 assert.equal(content(section.footerEvenBlocks),"Footer even");
});


test("DOCX: table header repetition is limited to the leading header group",()=>{
 const row=(text,header=false,height=1200)=>'<w:tr><w:trPr>'+(header?'<w:tblHeader/>':'')+'<w:trHeight w:val="'+height+'" w:hRule="atLeast"/></w:trPr><w:tc><w:p><w:r><w:t>'+text+'</w:t></w:r></w:p></w:tc></w:tr>';
 const xml='<w:document><w:body><w:tbl><w:tblPr><w:tblW w:w="3000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid>'+
  row("Encabezado",true,1200)+row("Fila normal",false,1200)+row("Fila marcada intermedia",true,1200)+row("Última fila",false,1200)+
  '</w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const table=model.blocks.find(b=>b.t==="tbl");
 assert.ok(table);
 assert.deepEqual(table.tbl.rows.map(r=>r.header),[true,false,true,false]);
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[260,260],margin:24,fonts});
 renderDocx(doc,model);
 assert.ok(doc.pageCount>=2,"the fixture should exercise table pagination");
 const pdf=doc.toBuffer();
 assert.ok(pdf.length>500);
});


test("DOCX: splits tall table rows between complete cell paragraphs",()=>{
 const paragraphs=Array.from({length:24},(_,i)=>'<w:p><w:r><w:t>Contenido de fila '+i+'</w:t></w:r></w:p>').join('');
 const xml='<w:document><w:body><w:tbl><w:tblPr><w:tblW w:w="3000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:tc>'+paragraphs+'</w:tc></w:tr></w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[260,220],margin:24,fonts});
 renderDocx(doc,model);
 assert.ok(doc.pageCount>=2,"a tall row with multiple paragraphs must continue on later pages");
 assert.ok(doc.toBuffer().length>500);
});


test("DOCX: splits a single long table paragraph at line boundaries",()=>{
 const text=Array.from({length:420},(_,i)=>"palabra"+i).join(" ");
 const xml='<w:document><w:body><w:tbl><w:tblPr><w:tblW w:w="3000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>'+text+'</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[260,220],margin:24,fonts});
 const linePages=[]; const originalDrawLine=doc.drawLayoutLine.bind(doc);
 doc.drawLayoutLine=(line,x,y,width,align)=>{linePages.push(doc.pageCount);return originalDrawLine(line,x,y,width,align);};
 renderDocx(doc,model);
 assert.ok(doc.pageCount>=2,"a single paragraph taller than a page must split across pages");
 const linesPerPage=new Map(); for(const page of linePages) linesPerPage.set(page,(linesPerPage.get(page)??0)+1);
 assert.ok([...linesPerPage.values()].every(count=>count>=2),"widow control must avoid a one-line page fragment: "+JSON.stringify([...linesPerPage]));
 assert.ok(doc.toBuffer().length>1000);
});


test("DOCX: closes and reopens vertical-merge borders across page breaks",()=>{
 const border='<w:tblBorders><w:top w:val="single"/><w:bottom w:val="single"/><w:insideH w:val="single"/></w:tblBorders>';
 const row=(merge,text)=>'<w:tr><w:trPr><w:trHeight w:val="1800" w:hRule="atLeast"/></w:trPr><w:tc><w:tcPr>'+merge+'</w:tcPr><w:p><w:r><w:t>'+text+'</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Celda lateral</w:t></w:r></w:p></w:tc></w:tr>';
 const xml='<w:document><w:body><w:tbl><w:tblPr>'+border+'</w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>'+row('<w:vMerge w:val="restart"/>','Inicio combinado')+row('<w:vMerge/>','Continuación combinada')+'</w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const table=model.blocks.find(b=>b.t==="tbl");
 assert.ok(table);
 assert.equal(table.tbl.rows[0].cells[0].vmerge,"restart");
 assert.equal(table.tbl.rows[1].cells[0].vmerge,"cont");
 assert.ok(table.tbl.rows[0].minH>=90&&table.tbl.rows[1].minH>=90,"row heights must force a page break: "+JSON.stringify(table.tbl.rows.map(r=>r.minH)));
 assert.ok(table.tbl.borders.insideH,"table must expose its horizontal border: "+JSON.stringify(table.tbl.borders));
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[260,220],margin:24,fonts});
 const lines=[],breaks=[]; const originalLine=doc.line.bind(doc),originalBreak=doc.pageBreak.bind(doc);
 doc.pageBreak=()=>{breaks.push(doc.y);return originalBreak();};
 doc.line=(x1,y1,x2,y2,style)=>{lines.push({x1,y1,x2,y2});return originalLine(x1,y1,x2,y2,style);};
 renderDocx(doc,model);
 assert.ok(doc.pageCount>=2,"the vertical merge must cross a page break");
 assert.ok(lines.some(l=>Math.abs(l.y1-breaks[0])<0.1&&Math.abs(l.y2-breaks[0])<0.1),"the merged cell bottom border must close on the previous page: "+JSON.stringify({breaks,lines}));
 assert.ok(lines.filter(l=>Math.abs(l.y1-24)<0.1&&Math.abs(l.y2-24)<0.1).length>=2,"the merged cell top border must reopen on the next page: "+JSON.stringify({breaks,lines}));
});


test("DOCX: rejects orphaned and geometry-mismatched vertical merges",()=>{
 const row=(cells)=>'<w:tr>'+cells+'</w:tr>';
 const cell=(merge,span=1)=>'<w:tc><w:tcPr>'+(span>1?'<w:gridSpan w:val="'+span+'"/>':'')+merge+'</w:tcPr><w:p><w:r><w:t>celda</w:t></w:r></w:p></w:tc>';
 const orphan='<w:document><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>'+row(cell('<w:vMerge/>')+cell(''))+'</w:tbl></w:body></w:document>';
 const orphanModel=readDocx(zipPackage([["word/document.xml",orphan]]));
 assert.equal(orphanModel.blocks.find(b=>b.t==="tbl").tbl.rows[0].cells[0].vmerge,null,"a first-row continuation has no origin");
 const mismatch='<w:document><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>'+row(cell('<w:vMerge w:val="restart"/>',2)+cell(''))+row(cell('<w:vMerge/>')+cell('')+cell(''))+'</w:tbl></w:body></w:document>';
 const mismatchModel=readDocx(zipPackage([["word/document.xml",mismatch]]));
 const rows=mismatchModel.blocks.find(b=>b.t==="tbl").tbl.rows;
 assert.equal(rows[0].cells[0].vmerge,"restart");
 assert.equal(rows[1].cells[0].vmerge,null,"a continuation with a different gridSpan must not extend the merge");
});

test("DOCX: only accepts the OOXML vMerge restart and continue values",()=>{
 const row=(merge)=>'<w:tr><w:tc><w:tcPr>'+merge+'</w:tcPr><w:p><w:r><w:t>celda</w:t></w:r></w:p></w:tc></w:tr>';
 const xml='<w:document><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1000"/></w:tblGrid>'+
  row('<w:vMerge w:val="restart"/>')+
  row('<w:vMerge w:val="continue"/>')+
  row('<w:vMerge w:val="continuation"/>')+
  '</w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const rows=model.blocks.find(b=>b.t==="tbl").tbl.rows;
 assert.equal(rows[0].cells[0].vmerge,"restart");
 assert.equal(rows[1].cells[0].vmerge,"cont","the explicit OOXML continue value is accepted");
 assert.equal(rows[2].cells[0].vmerge,null,"unknown values must not be interpreted as continuation");
 assert.ok(model.warnings.some(w=>w.includes("vMerge inválido (continuation)")));
});

test("DOCX: matches vertical merges using gridBefore column offsets",()=>{
 const row=(cells,props="")=>'<w:tr>'+props+cells+'</w:tr>';
 const cell=(merge="")=>'<w:tc><w:tcPr>'+merge+'</w:tcPr><w:p><w:r><w:t>celda</w:t></w:r></w:p></w:tc>';
 const xml='<w:document><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>'+
  row(cell()+cell('<w:vMerge w:val="restart"/>'))+
  row(cell('<w:vMerge/>'),'<w:trPr><w:gridBefore w:val="1"/></w:trPr>')+
  '</w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const rows=model.blocks.find(b=>b.t==="tbl").tbl.rows;
 assert.equal(rows[0].cells[1].vmerge,"restart");
 assert.equal(rows[0].cells[0].gridStart,0);
 assert.equal(rows[0].cells[1].gridStart,1);
 assert.equal(rows[1].cells[0].gridStart,1,"gridBefore must be retained as the cell's actual grid position");
 assert.equal(rows[1].cells[0].vmerge,"cont","gridBefore must shift the continuation to the second grid column");
 const invalid=xml.replace('w:val="1"','w:val="-1"');
 const normalized=readDocx(zipPackage([["word/document.xml",invalid]]));
 assert.equal(normalized.blocks.find(b=>b.t==="tbl").tbl.rows[1].cells[0].vmerge,null);
 assert.ok(normalized.warnings.some(w=>w.includes("gridBefore inválido")));
});

test("DOCX: bounds hostile abstract and paragraph numbering levels",()=>{
 const numbering='<w:numbering><w:abstractNum w:abstractNumId="0">'+
  '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>'+
  '<w:lvl w:ilvl="1000000000"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>'+
  '</w:abstractNum><w:num w:numId="4"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
 const paragraph=(level,text)=>'<w:p><w:pPr><w:numPr><w:ilvl w:val="'+level+'"/><w:numId w:val="4"/></w:numPr></w:pPr><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const xml='<w:document><w:body>'+paragraph(1000000000,"nivel invalido")+paragraph(-1,"nivel negativo")+paragraph("1.5","nivel decimal")+paragraph(0,"nivel normal")+'</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 const paragraphs=model.blocks.filter(b=>b.t==="p");
 assert.ok(paragraphs[0].spans[0].text.startsWith("nivel invalido"),"an out-of-range ilvl must not create a numbering prefix");
 assert.ok(paragraphs[1].spans[0].text.startsWith("nivel negativo"),"a negative ilvl must not create a numbering prefix");
 assert.ok(paragraphs[2].spans[0].text.startsWith("nivel decimal"),"a non-integer ilvl must not create a numbering prefix");
 assert.ok(paragraphs[3].spans[0].text.startsWith("1.\t"),"valid zero-based level numbering must remain intact");
 assert.ok(model.warnings.some(w=>w.includes("nivel ilvl inválido")),"out-of-range abstract levels must be reported");
 assert.ok(model.warnings.some(w=>w.includes("w:ilvl inválido")),"invalid paragraph levels must be reported");
});

test("DOCX: honors numbering startOverride and per-number level overrides",()=>{
 const numbering='<w:numbering>'+
  '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>'+
  '<w:num w:numId="7"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"/></w:lvlOverride></w:num>'+
  '<w:num w:numId="8"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:lvl><w:start w:val="3"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1)"/></w:lvl></w:lvlOverride></w:num>'+
  '</w:numbering>';
 const paragraph=(id,text)=>'<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="'+id+'"/></w:numPr></w:pPr><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const xml='<w:document><w:body>'+paragraph(7,"cinco")+paragraph(7,"seis")+paragraph(8,"letra")+'</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 const paragraphs=model.blocks.filter(b=>b.t==="p");
 assert.ok(paragraphs[0].spans[0].text.startsWith("5.\t"),"startOverride must set the first list item to five");
 assert.ok(paragraphs[1].spans[0].text.startsWith("6.\t"),"the override must increment subsequent list items");
 assert.ok(paragraphs[2].spans[0].text.startsWith("c)\t"),"a per-num level override must replace abstract numbering format");
});

test("DOCX: ignores invalid numbering overrides with a warning",()=>{
 const numbering='<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="4"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="0"/></w:lvlOverride></w:num></w:numbering>';
 const xml='<w:document><w:body><w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="4"/></w:numPr></w:pPr><w:r><w:t>uno</w:t></w:r></w:p></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 assert.ok(model.warnings.some(w=>w.includes("w:startOverride DOCX no positivo")));
 assert.ok(model.blocks.find(b=>b.t==="p").spans[0].text.startsWith("1.\t"));
});

test("DOCX: follows lvlRestart defaults and explicit never-restart rules",()=>{
 const numbering='<w:numbering>'+
  '<w:abstractNum w:abstractNumId="0">'+
   '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>'+
   '<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl>'+
  '</w:abstractNum>'+
  '<w:num w:numId="9"><w:abstractNumId w:val="0"/></w:num>'+
  '<w:num w:numId="10"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="1"><w:lvl><w:lvlRestart w:val="0"/><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:lvlOverride></w:num>'+
  '<w:abstractNum w:abstractNumId="1">'+
   '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>'+
   '<w:lvl w:ilvl="1"><w:lvlRestart w:val="0"/><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl>'+
  '</w:abstractNum>'+
  '<w:num w:numId="12"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="1"><w:lvl><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:lvlOverride></w:num>'+
  '</w:numbering>';
 const paragraph=(id,level,text)=>'<w:p><w:pPr><w:numPr><w:ilvl w:val="'+level+'"/><w:numId w:val="'+id+'"/></w:numPr></w:pPr><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const xml='<w:document><w:body>'+
  paragraph(9,0,"A")+paragraph(9,1,"A.1")+paragraph(9,1,"A.2")+paragraph(9,0,"B")+paragraph(9,1,"B.1")+
  paragraph(10,0,"C")+paragraph(10,1,"C.1")+paragraph(10,1,"C.2")+paragraph(10,0,"D")+paragraph(10,1,"D.3")+
  paragraph(12,0,"E")+paragraph(12,1,"E.1")+paragraph(12,1,"E.2")+paragraph(12,0,"F")+paragraph(12,1,"F.3")+
  '</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 const labels=model.blocks.filter(b=>b.t==="p").map(b=>b.spans[0].text.replace(/\t+$/, ""));
 assert.deepEqual(labels,["1.","1.1","1.2","2.","2.1","1.","1.1","1.2","2.","2.3","1.","1.1","1.2","2.","2.3"]);
});

test("DOCX: warns and safely defaults invalid lvlRestart values",()=>{
 const numbering='<w:numbering><w:abstractNum w:abstractNumId="0">'+
  '<w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>'+
  '<w:lvl w:ilvl="1"><w:lvlRestart w:val="3"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl>'+
  '</w:abstractNum><w:num w:numId="11"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
 const xml='<w:document><w:body><w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="11"/></w:numPr></w:pPr><w:r><w:t>nested</w:t></w:r></w:p></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 assert.ok(model.warnings.some(w=>w.includes("w:lvlRestart inválido")));
 assert.ok(model.blocks.find(b=>b.t==="p").spans[0].text.startsWith("1.1\t"));
});

test("DOCX: invalid instance lvlRestart falls back to abstract restart rule",()=>{
 const numbering='<w:numbering><w:abstractNum w:abstractNumId="0">'+
  '<w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>'+
  '<w:lvl w:ilvl="1"><w:lvlRestart w:val="0"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl>'+
  '</w:abstractNum><w:num w:numId="13"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="1"><w:lvl><w:lvlRestart w:val="5"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:lvlOverride></w:num></w:numbering>';
 const paragraph=(level,text)=>'<w:p><w:pPr><w:numPr><w:ilvl w:val="'+level+'"/><w:numId w:val="13"/></w:numPr></w:pPr><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const xml='<w:document><w:body>'+paragraph(0,"A")+paragraph(1,"A.1")+paragraph(1,"A.2")+paragraph(0,"B")+paragraph(1,"B.3")+'</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 const labels=model.blocks.filter(b=>b.t==="p").map(b=>b.spans[0].text.split("\t")[0]);
 assert.deepEqual(labels,["1.","1.1","1.2","2.","2.3"]);
 assert.ok(model.warnings.some(w=>w.includes("w:lvlRestart inválido en numId 13")));
});

test("DOCX: legal numbering formats every referenced level as decimal",()=>{
 const numbering='<w:numbering>'+
  '<w:abstractNum w:abstractNumId="0">'+
   '<w:lvl w:ilvl="0"><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%1."/></w:lvl>'+
   '<w:lvl w:ilvl="1"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl>'+
  '</w:abstractNum>'+
  '<w:num w:numId="20"><w:abstractNumId w:val="0"/></w:num>'+
  '<w:num w:numId="21"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="1"><w:lvl><w:isLgl/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:lvlOverride></w:num>'+
  '<w:num w:numId="22"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="1"><w:lvl><w:isLgl w:val="0"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:lvlOverride></w:num>'+
  '</w:numbering>';
 const paragraph=(id)=>'<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="'+id+'"/></w:numPr></w:pPr><w:r><w:t>item</w:t></w:r></w:p>';
 const xml='<w:document><w:body>'+paragraph(20)+paragraph(21)+paragraph(22)+'</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 const labels=model.blocks.filter(b=>b.t==="p").map(b=>b.spans[0].text.split("\t")[0]);
 assert.deepEqual(labels,["i.1","1.1","i.1"]);
});

test("DOCX: supports hexadecimal, no-number and Unicode enclosed numbering formats",()=>{
 const formats=[
  ["hex",10,"A."],["none",1,""],["decimalEnclosedCircle",3,"③."],
  ["decimalEnclosedParen",20,"⒇."],["decimalEnclosedParen",21,"21."],
  ["decimalEnclosedFullstop",1,"⒈."],["decimalEnclosedFullstop",20,"⒛."],
  ["decimalEnclosedFullstop",21,"21."],["decimalFullWidth",12,"１２."]
 ];
 const numbering='<w:numbering>'+formats.map(([fmt,start],index)=>
  '<w:abstractNum w:abstractNumId="'+(30+index)+'"><w:lvl w:ilvl="0"><w:start w:val="'+start+'"/><w:numFmt w:val="'+fmt+'"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>'+
  '<w:num w:numId="'+(30+index)+'"><w:abstractNumId w:val="'+(30+index)+'"/></w:num>'
 ).join('')+'</w:numbering>';
 const paragraph=(id)=>'<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="'+id+'"/></w:numPr></w:pPr><w:r><w:t>item</w:t></w:r></w:p>';
 const xml='<w:document><w:body>'+formats.map((_,index)=>paragraph(30+index)).join('')+'</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/numbering.xml",numbering]]));
 const labels=model.blocks.filter(b=>b.t==="p").map(b=>b.spans[0].text.split("\t")[0]);
 assert.deepEqual(labels,formats.map(([, ,expected])=>expected));
});

test("DOCX: applies bounded XML depth to document and auxiliary OOXML parts",()=>{
 const deep="<x>".repeat(130)+"</x>".repeat(130);
 const valid="<w:document><w:body><w:p><w:r><w:t>válido</w:t></w:r></w:p></w:body></w:document>";
 const base=[["word/document.xml",valid]];
 const parts=[
  "word/document.xml",
  "word/settings.xml",
  "word/styles.xml",
  "word/numbering.xml",
  "word/theme/theme1.xml",
  "docProps/core.xml"
 ];
 for(const part of parts){
  const entries=base.filter(([name])=>name!==part);
  entries.push([part,part==="word/document.xml"?"<w:document><w:body>"+deep+"</w:body></w:document>":deep]);
  assert.throws(()=>readDocx(zipPackage(entries)),/profundidad máxima/,"XML depth limit was not applied to "+part);
 }
 const model=readDocx(zipPackage(base));
 assert.equal(model.blocks.length,1);
});


test("DOCX: normalizes unsafe gridSpan values before table layout",()=>{
 const values=["0","-2","1001","1.5","999999999999999999999"];
 for(const value of values){
  const xml='<w:document><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:gridSpan w:val="'+value+'"/></w:tcPr><w:p><w:r><w:t>seguro</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
  const model=readDocx(zipPackage([["word/document.xml",xml]]));
  const cell=model.blocks.find(b=>b.t==="tbl").tbl.rows[0].cells[0];
  assert.equal(cell.span,1,"invalid gridSpan "+value+" must fall back to one column");
  assert.ok(model.warnings.some(w=>w.includes("gridSpan inválido")),"invalid gridSpan must be reported");
 }
 const valid='<w:document><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p/></w:tc></w:tr></w:tbl></w:body></w:document>';
 assert.equal(readDocx(zipPackage([["word/document.xml",valid]])).blocks.find(b=>b.t==="tbl").tbl.rows[0].cells[0].span,2);
});


test("DOCX: keeps table headings with the following paragraph when they fit",()=>{
 const filler=Array.from({length:26},(_,i)=>"RELLENO"+i).join(" ");
 const body=Array.from({length:16},(_,i)=>(i===0?"CUERPO_INICIAL":"contenido")+i).join(" ");
 const para=(text,props="")=>'<w:p>'+props+'<w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const xml='<w:document><w:body><w:tbl><w:tblPr><w:tblW w:w="3000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:tc>'+para(filler)+para("TITULO_KEEP_NEXT",'<w:pPr><w:keepNext/></w:pPr>')+para(body)+'</w:tc></w:tr></w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const table=model.blocks.find(b=>b.t==="tbl");
 assert.ok(table&&table.tbl.rows[0].cells[0].blocks[1].st.keepNext,"the heading keepNext property must be parsed");
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[260,220],margin:24,fonts});
 const drawn=[]; const original=doc.drawLayoutLine.bind(doc);
 doc.drawLayoutLine=(line,x,y,width,align)=>{drawn.push({page:doc.pageCount,text:line.tokens.map(t=>t.text).join("")});return original(line,x,y,width,align);};
 renderDocx(doc,model);
 const title=drawn.find(x=>x.text.includes("TITULO_KEEP_NEXT"));
 const bodyLine=drawn.find(x=>x.text.includes("CUERPO_INICIAL"));
 const fillerLine=drawn.find(x=>x.text.includes("RELLENO0"));
 assert.ok(title&&bodyLine&&fillerLine,"the three paragraph groups must be drawn");
 assert.ok(doc.pageCount>=2,"the fixture must cross a page boundary");
 assert.ok(fillerLine.page<=title.page,"the filler must precede the kept heading");
 assert.equal(title.page,bodyLine.page,"w:keepNext must move the heading with the following paragraph");
});


test("DOCX: keeps document headings with the following paragraph", () => {
 const filler = Array.from({length: 58}, (_, i) => "RELLENO" + i).join(" ");
 const body = Array.from({length: 18}, (_, i) => (i === 0 ? "CUERPO_INICIAL" : "contenido") + i).join(" ");
 const para = (text, props = "") => '<w:p>' + props + '<w:r><w:t>' + text + '</w:t></w:r></w:p>';
 const xml = '<w:document><w:body>' + para(filler) + para("TITULO_KEEP_NEXT_GLOBAL", '<w:pPr><w:keepNext/></w:pPr>') + para(body) + '</w:body></w:document>';
 const model = readDocx(zipPackage([["word/document.xml", xml]]));
 assert.equal(model.blocks[1].st.keepNext, true, "keepNext must be parsed on document paragraphs");
 const fonts = {regular: readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"), bold: readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc = new PdfDocument({pageSize: [260, 220], margin: 24, fonts});
 const drawn = []; const original = doc.drawLayoutLine.bind(doc);
 doc.drawLayoutLine = (line, x, y, width, align) => { drawn.push({page: doc.pageCount, text: line.tokens.map(t => t.text).join("")}); return original(line, x, y, width, align); };
 renderDocx(doc, model);
 const fillerLine = drawn.find(x => x.text.includes("RELLENO0"));
 const titleLine = drawn.find(x => x.text.includes("TITULO_KEEP_NEXT_GLOBAL"));
 const bodyLine = drawn.find(x => x.text.includes("CUERPO_INICIAL"));
 assert.ok(fillerLine && titleLine && bodyLine, "all paragraphs must be rendered");
 assert.ok(doc.pageCount >= 2, "fixture must cross a page boundary");
 assert.ok(fillerLine.page < titleLine.page, "filler must remain on the previous page");
 assert.equal(titleLine.page, bodyLine.page, "keepNext must move the heading with the following paragraph");
});


test("DOCX: keeps headings with the first following table row", () => {
 const filler = Array.from({length: 58}, (_, i) => "RELLENO" + i).join(" ");
 const para = (text, props = "") => '<w:p>' + props + '<w:r><w:t>' + text + '</w:t></w:r></w:p>';
 const row = '<w:tr><w:tc>' + para("TABLA_INICIAL") + '</w:tc></w:tr>';
 const table = '<w:tbl><w:tblPr><w:tblW w:w="3000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid>' + row + '</w:tbl>';
 const xml = '<w:document><w:body>' + para(filler) + para("TITULO_ANTES_TABLA", '<w:pPr><w:keepNext/></w:pPr>') + table + '</w:body></w:document>';
 const model = readDocx(zipPackage([["word/document.xml", xml]]));
 const fonts = {regular: readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"), bold: readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc = new PdfDocument({pageSize: [260, 220], margin: 24, fonts});
 const drawn = []; const original = doc.drawLayoutLine.bind(doc);
 doc.drawLayoutLine = (line, x, y, width, align) => { drawn.push({page: doc.pageCount, text: line.tokens.map(t => t.text).join("")}); return original(line, x, y, width, align); };
 renderDocx(doc, model);
 const fillerLine = drawn.find(x => x.text.includes("RELLENO0"));
 const titleLine = drawn.find(x => x.text.includes("TITULO_ANTES_TABLA"));
 const tableLine = drawn.find(x => x.text.includes("TABLA_INICIAL"));
 assert.ok(fillerLine && titleLine && tableLine, "all content must be rendered");
 assert.ok(doc.pageCount >= 2, "fixture must cross a page boundary");
 assert.ok(fillerLine.page < titleLine.page, "filler must remain before the kept heading");
 assert.equal(titleLine.page, tableLine.page, "keepNext must keep the heading with the first table row");
});
test("DOCX: validates trailing omitted table grid columns",()=>{
 const make=(trPr="",cells='<w:tc><w:tcPr/><w:p/></w:tc>')=>
  '<w:document><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid><w:tr><w:trPr>'+trPr+'</w:trPr>'+cells+'</w:tr></w:tbl></w:body></w:document>';
 const read=(xml)=>readDocx(zipPackage([["word/document.xml",xml]]));
 const valid=read(make('<w:gridAfter w:val="1"/>'));
 assert.equal(valid.blocks.find(b=>b.t==="tbl").tbl.rows[0].cells.length,1);
 assert.ok(!valid.warnings.some(w=>w.includes("gridAfter inválido")));
 const invalid=read(make('<w:gridAfter w:val="-1"/>'));
 assert.ok(invalid.warnings.some(w=>w.includes("gridAfter inválido")));
 const overflow=read(make('<w:gridAfter w:val="2"/>'));
 assert.ok(overflow.warnings.some(w=>w.includes("excede la cuadrícula declarada")));
 const badNumber=read(make('<w:gridAfter w:val="1001"/>'));
 assert.ok(badNumber.warnings.some(w=>w.includes("gridAfter inválido")));
 const fractional=read(make('<w:gridAfter w:val="1.5"/>'));
 assert.ok(fractional.warnings.some(w=>w.includes("gridAfter inválido")));
 const exactGrid=read(make('<w:gridBefore w:val="1"/><w:gridAfter w:val="0"/>'));
 assert.ok(!exactGrid.warnings.some(w=>w.includes("excede la cuadrícula declarada")),"leading omission plus cell span must fit the declared grid");
 const combinedOverflow=read(make('<w:gridBefore w:val="1"/><w:gridAfter w:val="1"/>'));
 assert.ok(combinedOverflow.warnings.some(w=>w.includes("excede la cuadrícula declarada")),"leading and trailing omissions must both count toward row width");
});


 
test("DOCX: honors cantSplit rows during pagination",()=>{
 const para=(text)=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const filler=Array.from({length:9},(_,i)=>para("RELLENO_CANTSPLIT_"+i)).join('');
 const rowText=Array.from({length:6},(_,i)=>"FILA_CANTSPLIT_"+i);
 const cells=rowText.map(para).join('');
 const table='<w:tbl><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc>'+cells+'</w:tc></w:tr></w:tbl>';
 const xml='<w:document><w:body>'+filler+table+'</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const row=model.blocks.find(b=>b.t==="tbl").tbl.rows[0];
 assert.equal(row.cantSplit,true);
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[260,220],margin:24,fonts});
 const drawn=[]; const original=doc.drawLayoutLine.bind(doc);
 doc.drawLayoutLine=(line,x,y,width,align)=>{drawn.push({page:doc.pageCount,text:line.tokens.map(t=>t.text).join("")});return original(line,x,y,width,align);};
 renderDocx(doc,model);
 const fillerLines=drawn.filter(x=>x.text.includes("RELLENO_CANTSPLIT_"));
 const rowLines=drawn.filter(x=>x.text.includes("FILA_CANTSPLIT_"));
 assert.equal(fillerLines.length,9,"all preceding paragraphs must render");
 assert.equal(rowLines.length,6,"all row paragraphs must render");
 assert.ok(Math.max(...fillerLines.map(x=>x.page))<Math.min(...rowLines.map(x=>x.page)),"the complete row must move to the next page when it cannot fit in the remaining space");
 assert.equal(new Set(rowLines.map(x=>x.page)).size,1,"a cantSplit row that fits on a fresh page must remain on one page");
 assert.ok(doc.toBuffer().length>500);
});


test("DOCX: splits cantSplit rows only when the complete row exceeds a fresh page",()=>{
 const para=(text)=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const labels=Array.from({length:24},(_,i)=>"ROW"+String(i).padStart(2,"0"));
 const cells=labels.map(para).join('');
 const table='<w:tbl><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc>'+cells+'</w:tc></w:tr></w:tbl>';
 const xml='<w:document><w:body>'+table+'</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 assert.equal(model.blocks.find(b=>b.t==="tbl").tbl.rows[0].cantSplit,true);
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[220,160],margin:20,fonts});
 const drawn=[]; const original=doc.drawLayoutLine.bind(doc);
 doc.drawLayoutLine=(line,x,y,width,align)=>{drawn.push({page:doc.pageCount,y,text:line.tokens.map(t=>t.text).join("")});return original(line,x,y,width,align);};
 renderDocx(doc,model);
 const rowLines=drawn.filter(x=>x.text.includes("ROW"));
 assert.equal(rowLines.length,labels.length,"all paragraphs in the oversized row must render");
 assert.deepEqual(rowLines.flatMap(x=>[...x.text.matchAll(/ROW\d{2}/g)].map(m=>m[0])).sort(),labels.slice().sort(),"no row content may be lost");
 assert.ok(new Set(rowLines.map(x=>x.page)).size>1,"an oversized cantSplit row must split when it cannot fit on a fresh page");
 assert.ok(rowLines.every(x=>x.y<doc.bottomLimit),"no row paragraph may be drawn below the printable area");
});


test("DOCX: draws table outer borders through gridBefore and gridAfter gaps",()=>{
 const xml='<w:document><w:body><w:tbl><w:tblPr><w:tblBorders><w:top w:val="single"/><w:left w:val="single"/><w:bottom w:val="single"/><w:right w:val="single"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid><w:tr><w:trPr><w:gridBefore w:val="1"/><w:gridAfter w:val="1"/></w:trPr><w:tc><w:p><w:r><w:t>Celda central</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const row=model.blocks.find(b=>b.t==="tbl").tbl.rows[0];
 assert.equal(row.cells[0].gridStart,1);
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[320,240],margin:24,fonts});
 const lines=[]; const original=doc.line.bind(doc);
 doc.line=(x1,y1,x2,y2,style)=>{lines.push({x1,y1,x2,y2});return original(x1,y1,x2,y2,style);};
 renderDocx(doc,model);
 const vertical=(x)=>lines.some(l=>Math.abs(l.x1-x)<0.1&&Math.abs(l.x2-x)<0.1&&l.y2>l.y1);
 const horizontal=(x1,x2)=>lines.some(l=>Math.abs(l.y1-l.y2)<0.1&&Math.abs(l.x1-x1)<0.1&&Math.abs(l.x2-x2)<0.1);
 assert.ok(vertical(24),"gridBefore gap must retain the table's left outer border");
 assert.ok(vertical(174),"gridAfter gap must retain the table's right outer border");
 assert.ok(horizontal(24,74),"top and bottom borders must span the leading omitted grid cell");
 assert.ok(horizontal(124,174),"top and bottom borders must span the trailing omitted grid cell");
});

test("DOCX: draws table borders for a row with no explicit cells",()=>{
 const xml='<w:document><w:body><w:tbl><w:tblPr><w:tblBorders><w:top w:val="single"/><w:left w:val="single"/><w:bottom w:val="single"/><w:right w:val="single"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid><w:tr><w:trPr><w:gridBefore w:val="2"/><w:gridAfter w:val="0"/></w:trPr></w:tr></w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const doc=new PdfDocument({pageSize:[240,180],margin:24});
 const lines=[]; const original=doc.line.bind(doc);
 doc.line=(x1,y1,x2,y2,style)=>{lines.push({x1,y1,x2,y2});return original(x1,y1,x2,y2,style);};
 renderDocx(doc,model);
 assert.ok(lines.some(l=>Math.abs(l.x1-24)<0.1&&Math.abs(l.x2-124)<0.1&&Math.abs(l.y1-l.y2)<0.1),"empty omitted row must draw its full horizontal border");
 assert.ok(lines.some(l=>Math.abs(l.x1-24)<0.1&&Math.abs(l.x2-24)<0.1&&l.y2>l.y1),"empty omitted row must draw its left outer border");
 assert.ok(lines.some(l=>Math.abs(l.x1-124)<0.1&&Math.abs(l.x2-124)<0.1&&l.y2>l.y1),"empty omitted row must draw its right outer border");
});


test("DOCX: keeps outer and inside borders continuous across an empty grid row",()=>{
 const cell='<w:tc><w:p><w:r><w:t>dato</w:t></w:r></w:p></w:tc>';
 const borders='<w:tblBorders><w:top w:val="single"/><w:left w:val="single"/><w:bottom w:val="single"/><w:right w:val="single"/><w:insideH w:val="single"/></w:tblBorders>';
 const xml='<w:document><w:body><w:tbl><w:tblPr>'+borders+'</w:tblPr><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>'+
  '<w:tr>'+cell+cell+'</w:tr>'+
  '<w:tr><w:trPr><w:gridBefore w:val="2"/></w:trPr></w:tr>'+
  '<w:tr>'+cell+cell+'</w:tr>'+
  '</w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const doc=new PdfDocument({pageSize:[240,220],margin:24,fonts});
 const lines=[]; const original=doc.line.bind(doc);
 doc.line=(x1,y1,x2,y2,style)=>{lines.push({x1,y1,x2,y2});return original(x1,y1,x2,y2,style);};
 renderDocx(doc,model);
 const horizontal=lines.filter(l=>Math.abs(l.y1-l.y2)<0.1&&l.x1>=24-0.1&&l.x2<=124+0.1);
 const ys=[...new Set(horizontal.map(l=>Math.round(l.y1*10)/10))];
 const spansTableWidth=(y)=>{
  const segments=horizontal.filter(l=>Math.abs(l.y1-y)<0.1)
   .map(l=>[Math.min(l.x1,l.x2),Math.max(l.x1,l.x2)]).sort((a,b)=>a[0]-b[0]);
  let end=24;
  for(const [start,finish] of segments){
   if(start>end+0.1) break;
   end=Math.max(end,finish);
  }
  return end>=124-0.1;
 };
 assert.ok(ys.length>=4,"table perimeter and both sides of the empty middle row must retain horizontal rules: "+JSON.stringify({ys,lines}));
 assert.ok(ys.every(spansTableWidth),"horizontal rules must form continuous coverage across adjacent cell segments: "+JSON.stringify({ys,lines}));
 assert.ok(lines.some(l=>Math.abs(l.x1-24)<0.1&&Math.abs(l.x2-24)<0.1&&l.y2>l.y1),"left outer border must remain continuous across the empty row");
 assert.ok(lines.some(l=>Math.abs(l.x1-124)<0.1&&Math.abs(l.x2-124)<0.1&&l.y2>l.y1),"right outer border must remain continuous across the empty row");
});

test("image cache uses content identity and reuses only byte-identical rasters",()=>{
 const first=tinyPng({raw:Buffer.from([0,255,0,0])});
 const sameBytes=Buffer.from(first);
 const different=tinyPng({raw:Buffer.from([0,0,255,0])});
 const doc=new PdfDocument({pageSize:"A4",margin:36});
 doc.image(first,{width:36,height:36});
 doc.image(sameBytes,{width:36,height:36});
 doc.image(different,{width:36,height:36});
 const report=doc.report();
 assert.equal(report.images.length,2,"byte-identical input must share one cached image resource, while different bytes remain distinct");
 assert.deepEqual(report.images.map(image=>image.uses).sort((a,b)=>a-b),[1,2],"the shared resource must retain both placements");
 const pdf=doc.toBuffer();
 assert.equal((pdf.toString("latin1").match(/\/Subtype \/Image/g)||[]).length,2,"the serialized PDF must contain exactly the two distinct image XObjects");
});

test("rotated flow images recalculate their bounding box after vertical fitting",()=>{
 const doc=new PdfDocument({pageSize:"A4",margin:36});
 const top=doc.y, bottom=doc.bottomLimit, available=bottom-top;
 const placed=doc.image(tinyPng(),{width:1000,height:1000,rotate:45,align:"left"});
 const envelope=placed.width*Math.SQRT1_2+placed.height*Math.SQRT1_2;
 assert.ok(Math.abs(envelope-available)<0.1,"rotated image must fit the printable page height");
 assert.ok(placed.x>=doc.margins.left-0.1,"left alignment must not be shifted by the pre-scaled bounding box");
 assert.ok(Math.abs(doc.y-(top+envelope+8))<0.1,"flow cursor must advance by the fitted rotated height");
 assert.ok(doc.y<=bottom+8.1,"image must not leave an oversized blank area after fitting");
});

test("image alignment end is right-aligned and justify is rejected",()=>{
 const doc=new PdfDocument({pageSize:"A4",margin:36});
 const placed=doc.image(tinyPng(),{width:100,height:50,align:"end"});
 assert.ok(Math.abs(placed.x-(doc.margins.left+doc.contentWidth-100))<0.01);
 const before=doc.y;
 assert.throws(()=>doc.image(tinyPng(),{width:10,height:10,align:"justify"}),/Alineación de imagen/);
 assert.equal(doc.y,before);
});

test("image preflight warns below threshold before rounding displayed PPI",()=>{
 const doc=new PdfDocument({pageSize:"A4",margin:36});
 doc.image(tinyPng(),{width:72/99.6});
 const image=doc.report().images[0];
 assert.equal(image.minPpi,100,"the public report keeps integer PPI display");
 assert.ok(doc.report().warnings.some(w=>w.includes("resolución efectiva baja")),"99.6 PPI must warn even though the displayed value rounds to 100");
});

test("image preflight reports both axes and visible cropped pixel resolution",()=>{
 const doc=new PdfDocument({pageSize:"A4",margin:36});
 doc.image(tinyPng(),{width:72,height:36,crop:{l:0.5,t:0,r:0,b:0}});
 const image=doc.report().images[0];
 assert.equal(image.minPpi,1,"the cropped visible width must be used for horizontal PPI");
 assert.equal(image.maxPpi,2,"vertical PPI must also be included when placement is distorted");
 assert.equal(image.uses,1);
});

test("color helper results are deeply immutable and RGB conversion never aliases caller arrays",()=>{
 const alternate={c:0,m:100,y:0,k:0};
 const spot=spotColor("Immutable Spot",alternate,0.75);
 alternate.m=0;
 assert.equal(spot.alternate.m,100,"spot alternate must be copied from caller input");
 assert.throws(()=>{spot.alternate.m=0;},TypeError);
 assert.throws(()=>{spot.tint=0;},TypeError);
 assert.deepEqual(toCmyk(spotColor("Half tint",{c:0,m:100,y:0,k:20},0.5)),
  [0,0.5,0,0.1],"spot preview CMYK must scale every alternate channel by the actual tint");
 assert.deepEqual(toRgb(spotColor("Zero tint",{c:100,m:100,y:100,k:100},0)),
  [255,255,255],"zero spot tint must preview as the unprinted substrate");
 assert.deepEqual(toRgb(spotColor("Half magenta",{c:0,m:100,y:0,k:0},0.5)),
  [255,128,255],"spot RGB preview must reflect partial tint coverage");
 for(const forged of [
  {kind:"spot",name:"Forged",alternate:{c:0,m:100,y:0,k:0},tint:NaN},
  {kind:"spot",name:"Forged",alternate:{c:0,m:100,y:0},tint:0.5},
  {kind:"spot",name:"Forged",alternate:{c:0,m:100,y:0,k:0},tint:1.5},
  {kind:"spot",name:" ",alternate:{c:0,m:100,y:0,k:0},tint:0.5},
 ]){
  assert.throws(()=>toCmyk(forged),/tinta plana|Tint|CMYK alternativo/,
   "hand-built spot objects must receive factory validation before preview");
 }

 const names=["Ink A","Ink B"];
 const alternates=[{c:100,m:0,y:0,k:0},{c:0,m:100,y:0,k:0}];
 const tints=[0.5,0.25];
 const device=deviceNColor(names,alternates,tints);
 names[0]="Changed";
 alternates[0].c=0;
 tints[0]=1;
 assert.equal(device.names[0],"Ink A");
 assert.equal(device.alternates[0].c,100);
 assert.equal(device.tints[0],0.5);
 assert.throws(()=>{device.names[0]="Changed";},TypeError);
 assert.throws(()=>{device.alternates[0].c=0;},TypeError);
 assert.throws(()=>{device.tints[0]=1;},TypeError);
 assert.throws(()=>{device.overprint=true;},TypeError);

 const input=[12,34,56];
 const output=toRgb(input);
 output[0]=255;
 assert.deepEqual(input,[12,34,56],"toRgb must return a fresh tuple rather than aliasing caller RGB data");
 // Sparse arrays bypass Array.prototype.some(); every RGB channel must exist.
 assert.throws(()=>toRgb([255,,0]),/RGB: los componentes deben ser números finitos/);
 assert.throws(()=>toRgb([255,undefined,0]),/RGB: los componentes deben ser números finitos/);
 assert.throws(()=>toRgb([255,NaN,0]),/RGB: los componentes deben ser números finitos/);
});

test("Separation spot inks emit named color spaces, tint transforms and overprint",()=>{
 const ink=spotColor("PANTONE 185 C",{c:0,m:91,y:76,k:0},0.75,{overprint:true});
 const doc=new PdfDocument({compress:false});
 doc.rect(12,12,80,32,{fill:ink});
 doc.line(12,52,92,52,{stroke:ink,lineWidth:2});
 const report=doc.report();
 assert.equal(report.colorOperators.spot,2);
 const pdf=doc.toBuffer().toString("latin1");
 assert.match(pdf,/\/ColorSpace\s*<<\s*\/CS1\s+\d+\s+\d+\s+R\s*>>/);
 assert.match(pdf,/\/Separation\s+\/PANTONE#20185#20C\s+\/DeviceCMYK\s+\d+\s+\d+\s+R/);
 assert.match(pdf,/\/FunctionType\s+2\s+\/Domain\s+\[0 1\]\s+\/C0\s+\[0 0 0 0\]\s+\/C1\s+\[0 0.91 0.76 0\]\s+\/N\s+1/);
 assert.match(pdf,/0.75 scn/);
 assert.match(pdf,/0.75 SCN/);
 assert.match(pdf,/\/OP\s+true\s+\/op\s+true\s+\/OPM\s+1/);
 assert.throws(()=>spotColor(" ",{c:0,m:0,y:0,k:100}),/nombre de tinta plana/);
 assert.throws(()=>spotColor("Bad",{c:0,m:0,y:0,k:100},1.1),/Tint de tinta plana/);
 // Public Color interfaces also allow object literals; serialization must not
 // trust callers to have used the validating factory helpers.
 const rawSpot={kind:"spot",name:"Raw Spot",alternate:{c:0,m:0,y:0,k:100},tint:1.25};
 assert.throws(()=>new PdfDocument().rect(1,1,5,5,{fill:rawSpot}),/Tint de tinta plana/);
 const rawDeviceN={kind:"deviceN",names:["Ink A","Ink B"],alternates:[{c:0,m:0,y:0,k:100},{c:0,m:100,y:0,k:0}],tints:[1,NaN]};
 assert.throws(()=>new PdfDocument().rect(1,1,5,5,{fill:rawDeviceN}),/Tint DeviceN/);
 const sparseDeviceN={kind:"deviceN",names:["Ink A",,"Ink C"],alternates:[{c:0,m:0,y:0,k:100},{c:0,m:100,y:0,k:0},{c:100,m:0,y:0,k:0}],tints:[1,1,1]};
 assert.throws(()=>new PdfDocument().rect(1,1,5,5,{fill:sparseDeviceN}),/nombre de tinta DeviceN/);
 const iterableDeviceN={kind:"deviceN",names:"Ink",alternates:[{c:0,m:0,y:0,k:100},{c:0,m:100,y:0,k:0},{c:100,m:0,y:0,k:0}],tints:[1,1,1]};
 assert.throws(()=>new PdfDocument().rect(1,1,5,5,{fill:iterableDeviceN}),/DeviceN requiere arrays/);
 const conflict=new PdfDocument();
 conflict.rect(1,1,5,5,{fill:spotColor("Same Ink",{c:0,m:0,y:0,k:100})});
 assert.throws(()=>conflict.rect(8,1,5,5,{fill:spotColor("Same Ink",{c:0,m:100,y:0,k:0})}),/dos colores alternativos/);
});
test("DeviceN inks preserve multiple colorants and Type 4 tint transforms",()=>{
 const ink=deviceNColor(
  ["PANTONE 185 C","PANTONE 286 C"],
  [{c:0,m:91,y:76,k:0},{c:100,m:66,y:0,k:2}],
  [0.55,0.7],
  {overprint:true},
 );
 const doc=new PdfDocument({compress:false});
 doc.rect(12,12,80,32,{fill:ink});
 assert.equal(doc.report().colorOperators.spot,1);
 const pdf=doc.toBuffer().toString("latin1");
 assert.match(pdf,/\/DeviceN\s+\[\/PANTONE#20185#20C\s+\/PANTONE#20286#20C\]\s+\/DeviceCMYK\s+\d+\s+\d+\s+R/);
 assert.match(pdf,/\/FunctionType\s+4\s+\/Domain\s+\[0 1 0 1\]\s+\/Range\s+\[0 1 0 1 0 1 0 1\]/);
 assert.match(pdf,/0.55 0.7 scn/);
 assert.match(pdf,/\/OP\s+true\s+\/op\s+true\s+\/OPM\s+1/);
 assert.throws(()=>deviceNColor(["Ink","Ink"],[{c:0,m:0,y:0,k:100},{c:0,m:0,y:0,k:100}],[1,1]),/nombres de tinta duplicados/);
 assert.throws(()=>deviceNColor(["Ink A","Ink B"],[{c:0,m:0,y:0,k:100}],[1,1]),/un color alternativo CMYK por cada tinta/);
 assert.throws(()=>deviceNColor(["Ink A","Ink B"],[{c:0,m:0,y:0,k:100},{c:0,m:0,y:0,k:100}],[1]),/un tint entre 0 y 1 por cada tinta/);
 const sparseNames=["Ink A",,];
 assert.throws(()=>deviceNColor(sparseNames,[{c:0,m:0,y:0,k:100},{c:0,m:0,y:0,k:100}],[1,1]),/Cada nombre de tinta DeviceN/);
});
test("DeviceN supports the advertised eight independent colorants",()=>{
 const names=["Ink 1","Ink 2","Ink 3","Ink 4","Ink 5","Ink 6","Ink 7","Ink 8"];
 const alternates=names.map((_,i)=>({c:(i*5)%100,m:(i*17)%100,y:(i*19)%100,k:(i*2)%100}));
 const tints=[0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8];
 const doc=new PdfDocument({compress:false});
 doc.rect(12,12,80,32,{fill:deviceNColor(names,alternates,tints,{overprint:true})});
 const pdf=doc.toBuffer().toString("latin1");
 assert.match(pdf,/\/FunctionType\s+4\s+\/Domain\s+\[0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1\]\s+\/Range\s+\[0 1 0 1 0 1 0 1\]/);
 const functionMatch=pdf.match(/\/FunctionType 4[^\n]*\nstream\n([\s\S]*?)\nendstream/);
 assert.ok(functionMatch,"DeviceN debe incrustar el programa FunctionType 4");
 const tokens=functionMatch[1].replace(/[{}]/g," ").trim().split(/\s+/);
 const evaluate=inputTints=>{
  const stack=[...inputTints];
  for(const token of tokens){
   if(/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(token)){stack.push(Number(token));continue;}
   if(token==="copy"){const count=stack.pop();assert.ok(Number.isInteger(count)&&count>0&&count<=stack.length);stack.push(...stack.slice(-count));continue;}
   if(token==="mul"||token==="sub"){
    const b=stack.pop(),a=stack.pop();assert.ok(Number.isFinite(a)&&Number.isFinite(b));
    stack.push(token==="mul"?a*b:a-b);continue;
   }
   if(token==="exch"){const b=stack.pop(),a=stack.pop();stack.push(b,a);continue;}
   if(token==="roll"){
    const shift=stack.pop(),count=stack.pop();assert.ok(Number.isInteger(shift)&&Number.isInteger(count)&&count>0&&count<=stack.length);
    const start=stack.length-count,values=stack.splice(start,count),offset=((shift%count)+count)%count;
    stack.push(...values.slice(offset),...values.slice(0,offset));continue;
   }
   if(token==="pop"){stack.pop();continue;}
   assert.fail("Operador inesperado en tint transform DeviceN: "+token);
  }
  return stack;
 };
 const stack=evaluate(tints);
 assert.equal(stack.length,4,"FunctionType 4 debe dejar exactamente cuatro componentes CMYK");
 for(let component=0;component<4;component++){
  const expected=1-alternates.reduce((product,alternate,index)=>product*(1-tints[index]*alternate[["c","m","y","k"][component]]/100),1);
  assert.ok(Math.abs(stack[component]-expected)<1e-9,"componente CMYK "+component+" incorrecto: "+stack[component]+" vs "+expected);
 }
 assert.deepEqual(evaluate(Array(8).fill(0)),[0,0,0,0],
  "zero DeviceN tints must preserve the no-ink CMYK endpoint");
 assert.match(functionMatch[1],/9 -1 roll/); assert.match(pdf,/0.1 0.2 0.3 0.4 0.5 0.6 0.7 0.8 scn/);
 assert.throws(()=>deviceNColor([...names,"Ink 9"],[...alternates,{c:0,m:0,y:0,k:0}],[...tints,0.9]),/entre 2 y 8/);
});
test("image placement rejects finite inputs whose derived geometry overflows",()=>{
 const doc=new PdfDocument({pageSize:"A4"});
 assert.throws(()=>doc.image(tinyPng(),{width:Number.MAX_VALUE,height:Number.MAX_VALUE,rotate:45}),
  /caja envolvente.*finitas y positivas/);
 assert.throws(()=>doc.image(tinyPng(),{width:Number.MAX_VALUE,crop:{l:0.9999999999999999,t:0,r:0,b:0}}),
  /dimensiones.*finitas y positivas|matriz.*no finitas/);
 assert.throws(()=>doc.image(tinyPng(),{x:Number.MAX_VALUE,y:0,width:Number.MAX_VALUE,height:10,rotate:45}),
  /matriz.*no finitas/);
 assert.throws(()=>doc.image(tinyPng(),{width:1e-300,height:Number.MAX_VALUE}),
  /ajuste de tamaño.*no finitas o no positivas/);
 assert.equal(doc.y,doc.margins.top,"overflowing derived geometry must not move the document cursor");
});

test("rotated image placement rejects finite corners whose transformed coordinates overflow",()=>{
 const doc=new PdfDocument({pageSize:"A4"});
 const beforeOps=doc.page.ops.length, beforeImages=doc.page.images.size;
 assert.throws(()=>doc.image(tinyPng(),{
  x:1.7e308,y:-1.7e308,width:9e306,height:9e306,rotate:45
 }),/matriz.*no finitas/);
 assert.equal(doc.page.ops.length,beforeOps,"invalid transformed geometry must not append PDF operators");
 assert.equal(doc.page.images.size,beforeImages,"invalid transformed geometry must not register an image resource");
 assert.equal(doc.y,doc.margins.top,"an explicit-position failure must not move the flow cursor");
});

test("image placement rejects invalid geometry before writing PDF operations",()=>{
 const doc=new PdfDocument({pageSize:"A4"});
 for(const options of [
  {width:0},{height:-1},{width:Infinity},{x:NaN},{y:Infinity},{rotate:NaN},
  {crop:{l:1,t:0,r:0,b:0}},{crop:{l:-0.1,t:0,r:0,b:0}},
  {crop:{l:0.8,t:0,r:0.2,b:0}},{align:"diagonal"},{align:"justify"}
 ]) assert.throws(()=>doc.image(tinyPng(),options),/imagen|imagen|Recorte|Alineación/);
 assert.equal(doc.y,doc.margins.top,"invalid placement must not move the document cursor");
});

test("TrueType snapshots the source buffer before deferred font embedding",()=>{
 const source=readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
 const expected=Buffer.from(source);
 const font=new TtfFont(source);
 source.fill(0);
 assert.deepEqual(font.data,expected,"parsed font data must not alias the caller's mutable buffer");
 assert.deepEqual(font.fullFont(),expected,"deferred full-font extraction must use the validated snapshot");
 const exposed=font.data;
 exposed.fill(0);
 assert.deepEqual(font.fullFont(),expected,"the public data getter must not expose mutable internal font bytes");
 const headTable=font.table("head");
 assert.ok(headTable);
 headTable.fill(0);
 assert.deepEqual(font.fullFont(),expected,"table() must return a defensive copy, not a view into the internal font bytes");
 const exposedTables=font.tables;
 exposedTables.clear();
 assert.deepEqual(font.fullFont(),expected,"the public table directory must not expose the internal map");
 const exposedRecord=font.tables.get("head");
 assert.ok(exposedRecord);
 exposedRecord.offset=0;
 assert.deepEqual(font.fullFont(),expected,"public table records must not expose mutable internal offsets");
});

test("TrueType rejects truncated tables and invalid loca offsets before subsetting",()=>{
 const original=readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
 assert.throws(()=>new TtfFont(original.subarray(0,20)),/Fuente dañada/);
 const brokenDirectory=Buffer.from(original);
 const count=brokenDirectory.readUInt16BE(4);
 let headOffset=-1,locaOffset=-1;
 for(let i=0;i<count;i++){
  const p=12+i*16,tag=brokenDirectory.toString("latin1",p,p+4),offset=brokenDirectory.readUInt32BE(p+8);
  if(tag==="head")headOffset=offset;
  if(tag==="loca")locaOffset=offset;
 }
 assert.ok(headOffset>0&&locaOffset>0);
 const badUnits=Buffer.from(original);badUnits.writeUInt16BE(0,headOffset+18);
 assert.throws(()=>new TtfFont(badUnits),/unitsPerEm/);
 const badLoca=Buffer.from(original);badLoca.writeUInt32BE(0xffffffff,locaOffset);
 const font=new TtfFont(badLoca);
 assert.throws(()=>font.subset(new Set([0])),/offsets de loca/);
});
test("TrueType valida límites y rangos de cmap antes de resolver glifos",()=>{
 const original=readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
 const parsed=new TtfFont(original);
 const cmap=parsed.tables.get("cmap");
 assert.ok(cmap);
 const badRecord=Buffer.from(original);
 const cmapCount=badRecord.readUInt16BE(cmap.offset+2);
 let selected=-1;
 for(let i=0;i<cmapCount;i++){
  const p=cmap.offset+4+i*8,platform=badRecord.readUInt16BE(p),encoding=badRecord.readUInt16BE(p+2);
  if(platform===3&&encoding===10){selected=p;break;}
 }
 assert.ok(selected>=0,"fixture must contain a Unicode format 12 cmap");
 const outside=Buffer.from(original);
 outside.writeUInt32BE(cmap.length-1,selected+4);
 assert.throws(()=>new TtfFont(outside),/tabla cmap Unicode truncada o inconsistente/);
 const badGroups=Buffer.from(original);
 const subtable=cmap.offset+badGroups.readUInt32BE(selected+4);
 badGroups.writeUInt32BE(0xffffffff,subtable+12);
 assert.throws(()=>new TtfFont(badGroups),/tabla cmap Unicode truncada o inconsistente/);
 const badRange=Buffer.from(original);
 const firstGroup=subtable+16;
 badRange.writeUInt32BE(parsed.numGlyphs,firstGroup+8);
 assert.throws(()=>new TtfFont(badRange),/tabla cmap Unicode truncada o inconsistente/);
 assert.equal(parsed.glyphId(-1),0);
 assert.equal(parsed.glyphId(0x110000),0);
 assert.equal(parsed.glyphId(1.5),0);
});
test("TrueType embedding honors OS/2 fsType no-subsetting and bitmap-only flags",()=>{
 const original=readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
 const parsed=new TtfFont(original);
 const os2=parsed.tables.get("OS/2");
 assert.ok(os2,"fixture font must expose OS/2");
 const noSubset=Buffer.from(original);
 noSubset.writeUInt16BE(0x0100,os2.offset+8);
 const restrictedSubset=new TtfFont(noSubset);
 assert.equal(restrictedSubset.noSubsetting,true);
 assert.throws(()=>restrictedSubset.subset(new Set([0])),/prohíbe crear subconjuntos/);
 const bitmapOnly=Buffer.from(original);
 bitmapOnly.writeUInt16BE(0x0200,os2.offset+8);
 assert.throws(()=>new TtfFont(bitmapOnly),/solo permite incrustación de mapas de bits/);
 const doc=new PdfDocument({fonts:{regular:noSubset}});
 doc.paragraph("No-subsetting font licensing fixture");
 const pdf=doc.toBuffer();
 const latin=pdf.toString("latin1");
 assert.match(latin,/\/CIDToGIDMap\s+\d+\s+\d+\s+R/,"full-font CID mappings must preserve original GIDs");
 assert.ok(!latin.includes("/CIDSet"),"a full font must not claim a subset CIDSet");
 const length1At=pdf.indexOf(Buffer.from("/Length1 "));
 assert.notEqual(length1At,-1,"the complete TrueType program must be embedded as FontFile2");
 const dictEnd=pdf.indexOf(Buffer.from(">>"),length1At);
 const dict=latin.slice(length1At,dictEnd);
 const compressedLength=Number(/\/Length\s+(\d+)/.exec(dict)?.[1]);
 const fontLength=Number(/\/Length1\s+(\d+)/.exec(dict)?.[1]);
 assert.ok(Number.isInteger(compressedLength)&&compressedLength>0);
 assert.equal(fontLength,noSubset.length);
 const streamToken=Buffer.from("stream\n");
 const streamStart=pdf.indexOf(streamToken,dictEnd)+streamToken.length;
 assert.ok(streamStart>=streamToken.length,"FontFile2 stream must be present");
 const embedded=inflateSync(pdf.subarray(streamStart,streamStart+compressedLength));
 assert.deepEqual(embedded,noSubset,"no-subsetting license must embed the original full font program byte-for-byte");
});
test("TTC faces with no-subsetting licenses are extracted as complete standalone SFNT fonts",()=>{
 const original=readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
 const parsed=new TtfFont(original);
 const os2=parsed.tables.get("OS/2");
 assert.ok(os2,"fixture TTF must expose OS/2");
 const noSubset=Buffer.from(original);
 noSubset.writeUInt16BE(0x0100,os2.offset+8);
 const faceOffset=16;
 const ttc=Buffer.alloc(faceOffset+noSubset.length);
 ttc.writeUInt32BE(0x74746366,0);
 ttc.writeUInt32BE(0x00010000,4);
 ttc.writeUInt32BE(1,8);
 ttc.writeUInt32BE(faceOffset,12);
 noSubset.copy(ttc,faceOffset);
 const tableCount=ttc.readUInt16BE(faceOffset+4);
 for(let i=0;i<tableCount;i++){
  const record=faceOffset+12+i*16;
  ttc.writeUInt32BE(ttc.readUInt32BE(record+8)+faceOffset,record+8);
 }
 const collection=new TtfFont(ttc);
 assert.equal(collection.isCollection,true);
 assert.equal(collection.noSubsetting,true);
 const full=collection.fullFont();
 assert.equal(full.readUInt32BE(0),0x00010000,"the embedded face must be standalone TrueType SFNT, not TTC");
 const extracted=new TtfFont(full);
 assert.equal(extracted.isCollection,false);
 assert.equal(extracted.noSubsetting,true);
 assert.equal(extracted.numGlyphs,collection.numGlyphs);
 let checksum=0;
 for(let i=0;i<full.length;i+=4)checksum=(checksum+full.readUInt32BE(i))>>>0;
 assert.equal(checksum,0xB1B0AFBA,"the extracted SFNT checksum adjustment must be valid");
 const doc=new PdfDocument({fonts:{regular:ttc}});
 doc.paragraph("Complete TTC face embedding");
 const pdf=doc.toBuffer();
 const latin=pdf.toString("latin1");
 assert.ok(!latin.includes("/CIDSet"),"full TTC face must not claim a subset CIDSet");
 const lengthAt=pdf.indexOf(Buffer.from("/Length1 "));
 assert.notEqual(lengthAt,-1);
 const dictEnd=pdf.indexOf(Buffer.from(">>"),lengthAt);
 const dict=latin.slice(lengthAt,dictEnd);
 const compressedLength=Number(/\/Length\s+(\d+)/.exec(dict)?.[1]);
 const fontLength=Number(/\/Length1\s+(\d+)/.exec(dict)?.[1]);
 assert.ok(Number.isInteger(compressedLength)&&compressedLength>0);
 assert.equal(fontLength,full.length);
 const streamToken=Buffer.from("stream\n");
 const streamStart=pdf.indexOf(streamToken,dictEnd)+streamToken.length;
 const embedded=inflateSync(pdf.subarray(streamStart,streamStart+compressedLength));
 assert.deepEqual(embedded,full,"the complete TTC face tables must be embedded without glyph subsetting");
});
test("text layout never splits a grapheme when wrapping an overlong word",()=>{
 const font=new TtfFont(readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"));
 const provider={pick:()=>({ttf:font,fauxBold:false,fauxItalic:false})};
 const style={font:"regular",size:11,color:"#000000",lang:"en_US"};
 const source="q\u0301".repeat(90);
 const layout=prepareLayout([{text:source,style}],provider,{width:28});
 const lines=[];
 while(!layout.done){const line=layout.next(28);if(line)lines.push(line);}
 assert.ok(lines.length>1,"fixture must exercise long-word wrapping");
 const lineTexts=lines.map(line=>line.tokens.filter(token=>token.kind==="word").map(token=>token.text).join(""));
 assert.equal(lineTexts.join(""),source,"wrapping must not lose or duplicate combining marks");
 const segmenter=new Intl.Segmenter(undefined,{granularity:"grapheme"});
 const validBoundaries=new Set([0]);
 let offset=0;
 for(const part of segmenter.segment(source)){offset+=part.segment.length;validBoundaries.add(offset);}
 offset=0;
 for(const lineText of lineTexts.slice(0,-1)){
  offset+=lineText.length;
  assert.ok(validBoundaries.has(offset),"a line boundary must fall between complete grapheme clusters");
 }
});



function iccTagOffset(profile, signature) {
 const count=profile.readUInt32BE(128);
 for(let index=0;index<count;index++){
  const entry=132+index*12;
  if(profile.toString("latin1",entry,entry+4)===signature) return profile.readUInt32BE(entry+4);
 }
 throw new Error("Missing ICC tag "+signature);
}
function buildMinimalPdfxOutputProfile(version = 2, includeBlackPoint = false) {
 const isV4=version===4;
 const tags = [
  {name:"desc",type:isV4?"mluc":"desc",size:isV4?30:91},
  {name:"cprt",type:isV4?"mluc":"text",size:isV4?30:9},
  {name:"wtpt",type:"XYZ ",size:20},
 ];
 {
  for(const name of ["A2B0","A2B1","A2B2"]) tags.push({name,data:buildMft1Tag(4,3,2,new Array(48).fill(128))});
  for(const name of ["B2A0","B2A1","B2A2"]) tags.push({name,data:buildMft1Tag(3,4,2,new Array(32).fill(128))});
  tags.push({name:"gamt",data:buildMft1Tag(3,1,2,new Array(8).fill(128))});
  if(includeBlackPoint) tags.push({name:"bkpt",type:"XYZ ",size:20});
 }
 let offset=132+tags.length*12;
 for(const tag of tags){tag.size=tag.data?.length??tag.size;tag.offset=offset;offset+=(tag.size+3)&~3;}
 const profile=Buffer.alloc(offset);
 profile.writeUInt32BE(offset,0);profile[8]=version;profile[9]=isV4?0x30:0x10;
 profile.write("prtr",12,"latin1");profile.write("CMYK",16,"latin1");
 profile.write("Lab ",20,"latin1");profile.write("acsp",36,"latin1");
 setIccD50Header(profile);profile.writeUInt32BE(0,64);
 profile.writeUInt32BE(tags.length,128);
 tags.forEach((tag,index)=>{
  const entry=132+index*12;
  profile.write(tag.name,entry,"latin1");
  profile.writeUInt32BE(tag.offset,entry+4);
  profile.writeUInt32BE(tag.size,entry+8);
  if(tag.data){tag.data.copy(profile,tag.offset);return;}
  profile.write(tag.type,tag.offset,"latin1");
  if(tag.type==="desc"){
   profile.writeUInt32BE(1,tag.offset+8);profile[tag.offset+12]=0;
   profile.writeUInt32BE(0,tag.offset+13);profile.writeUInt32BE(0,tag.offset+17);
  }
  if(tag.type==="text")profile[tag.offset+8]=0;
  if(tag.type==="mluc"){
   profile.writeUInt32BE(1,tag.offset+8);profile.writeUInt32BE(12,tag.offset+12);
   profile.write("enUS",tag.offset+16,"latin1");profile.writeUInt32BE(2,tag.offset+20);
   profile.writeUInt32BE(28,tag.offset+24);profile.writeUInt16BE(0x0041,tag.offset+28);
  }
  if(tag.name==="wtpt"){
   [0.9642,1,0.8249].forEach((value,i)=>profile.writeInt32BE(Math.round(value*65536),tag.offset+8+i*4));
  }
  if(tag.name==="bkpt"){
   [0.012,0.014,0.011].forEach((value,i)=>profile.writeInt32BE(Math.round(value*65536),tag.offset+8+i*4));
  }
 });
 return profile;
}
test("ICC desc: descripción ASCII respeta longitud, terminador y límites del tag", () => {
 const valid = buildMinimalPdfxOutputProfile(2);
 const offset = iccTagOffset(valid, "desc");
 valid.writeUInt32BE(8, offset + 8);
 valid.write("FOGRA39", offset + 12, "latin1");
 valid[offset + 19] = 0;
 assert.equal(IccProfile.parse(valid).description(), "FOGRA39");

 const missingTerminator = Buffer.from(valid);
 missingTerminator[offset + 19] = 0x39;
 assert.equal(IccProfile.parse(missingTerminator).description(), "");

 const oversizedCount = Buffer.from(valid);
 oversizedCount.writeUInt32BE(0xffffffff, offset + 8);
 assert.equal(IccProfile.parse(oversizedCount).description(), "");

 const zeroCount = Buffer.from(valid);
 zeroCount.writeUInt32BE(0, offset + 8);
 assert.equal(IccProfile.parse(zeroCount).description(), "");

 const reserved = Buffer.from(valid);
 reserved.writeUInt32BE(1, offset + 4);
 assert.equal(IccProfile.parse(reserved).description(), "");
});

test("ICC: parsed profiles are isolated from later caller buffer mutations",()=>{
 const source=buildMinimalPdfxOutputProfile(2);
 const parsed=IccProfile.parse(source);
 source.fill(0);
 const exposed=parsed.buf;
 exposed.fill(0);
 assert.doesNotThrow(()=>parsed.validatePdfxOutputProfile(),
  "lazy LUT validation must use the immutable snapshot captured at parse time, not source or getter buffers");
 const [x,y,z]=parsed.toXyz([0.25,0.5,0.75,0.1],"relative");
 assert.ok([x,y,z].every(Number.isFinite),"parsed profile transforms must remain usable after source mutation");
});

test("ICC: valida tags obligatorios y estructura de perfiles de salida PDF/X",()=>{
 const valid=buildMinimalPdfxOutputProfile(2);
 assert.doesNotThrow(()=>IccProfile.parse(valid).validatePdfxOutputProfile());
 const validV4=buildMinimalPdfxOutputProfile(4);
 assert.doesNotThrow(()=>IccProfile.parse(validV4).validatePdfxOutputProfile());
 const incompleteV4=Buffer.from(validV4);
 const a2b0=132+3*12;
 incompleteV4.write("xxxx",a2b0,"latin1");
 assert.throws(()=>IccProfile.parse(incompleteV4).validatePdfxOutputProfile(),/carece del tag obligatorio A2B0/);
 const v4Legacy=Buffer.from(validV4);v4Legacy.write("desc",iccTagOffset(validV4,"desc"),"latin1");
 assert.throws(()=>IccProfile.parse(v4Legacy).validatePdfxOutputProfile(),/incompatible con ICC v4/);
 const v2Mluc=Buffer.from(valid);v2Mluc.write("mluc",iccTagOffset(valid,"desc"),"latin1");
 assert.throws(()=>IccProfile.parse(v2Mluc).validatePdfxOutputProfile(),/incompatible con ICC v2/);
 const badMlucLanguage=Buffer.from(validV4);badMlucLanguage.write("EN",iccTagOffset(validV4,"desc")+16,"latin1");
 assert.throws(()=>IccProfile.parse(badMlucLanguage).validatePdfxOutputProfile(),/mluc contiene un registro/);
 const badMlucOffset=Buffer.from(validV4);badMlucOffset.writeUInt32BE(29,iccTagOffset(validV4,"desc")+24);
 assert.throws(()=>IccProfile.parse(badMlucOffset).validatePdfxOutputProfile(),/mluc contiene un registro/);
 const badMlucSurrogate=Buffer.from(validV4);badMlucSurrogate.writeUInt16BE(0xd800,iccTagOffset(validV4,"desc")+28);
 assert.throws(()=>IccProfile.parse(badMlucSurrogate).validatePdfxOutputProfile(),/surrogate incompleto/);
 const missing=Buffer.from(valid);missing.write("xxxx",132,"latin1");
 assert.throws(()=>IccProfile.parse(missing).validatePdfxOutputProfile(),/carece del tag obligatorio desc/);
 const incompleteV2=Buffer.from(valid);
 incompleteV2.write("xxxx",132+3*12,"latin1");
 assert.throws(()=>IccProfile.parse(incompleteV2).validatePdfxOutputProfile(),/carece del tag obligatorio A2B0/);
 const badA2BChannels=Buffer.from(valid);
 const a2bOffset=badA2BChannels.readUInt32BE(132+3*12+4);
 badA2BChannels[a2bOffset+8]=3;
 assert.throws(()=>IccProfile.parse(badA2BChannels).validatePdfxOutputProfile(),/Canales LUT ICC incompatibles/);
 const badInputCurve=Buffer.from(valid);
 const inputCurveOffset=iccTagOffset(valid,"A2B0")+48;
 badInputCurve[inputCurveOffset+1]=200;
 badInputCurve[inputCurveOffset+2]=100;
 assert.throws(()=>IccProfile.parse(badInputCurve).validatePdfxOutputProfile(),/Tabla de curva LUT ICC no monótona/);
 const badOutputCurve=Buffer.from(valid);
 const outputCurveOffset=iccTagOffset(valid,"A2B0")+48+4*256+4*3*2*2;
 badOutputCurve[outputCurveOffset+1]=220;
 badOutputCurve[outputCurveOffset+2]=80;
 assert.throws(()=>IccProfile.parse(badOutputCurve).validatePdfxOutputProfile(),/Tabla de curva LUT ICC no monótona/);
 const badGamutChannels=Buffer.from(valid);
 const gamutEntry=132+9*12;
 const gamutOffset=badGamutChannels.readUInt32BE(gamutEntry+4);
 const malformedGamut=buildMft1Tag(3,3,2,new Array(24).fill(128));
 const originalGamutSize=badGamutChannels.readUInt32BE(gamutEntry+8);
 assert.equal(gamutOffset+originalGamutSize,valid.length,"gamt debe ser el último tag del fixture");
 const expandedGamut=Buffer.concat([badGamutChannels,Buffer.alloc(malformedGamut.length-originalGamutSize)]);
 malformedGamut.copy(expandedGamut,gamutOffset);
 expandedGamut.writeUInt32BE(expandedGamut.length,0);
 expandedGamut.writeUInt32BE(malformedGamut.length,gamutEntry+8);
 assert.throws(()=>IccProfile.parse(expandedGamut).validatePdfxOutputProfile(),/gamt debe transformar tres canales PCS/);
 const badDescription=Buffer.from(valid);badDescription.write("text",iccTagOffset(valid,"desc"),"latin1");
 assert.throws(()=>IccProfile.parse(badDescription).validatePdfxOutputProfile(),/Tag ICC desc/);
 const badCopyright=Buffer.from(valid);badCopyright.write("desc",iccTagOffset(valid,"cprt"),"latin1");
 assert.throws(()=>IccProfile.parse(badCopyright).validatePdfxOutputProfile(),/cprt.*descripción|Tag ICC cprt/);
 const badWhiteType=Buffer.from(valid);badWhiteType.write("text",iccTagOffset(valid,"wtpt"),"latin1");
 assert.throws(()=>IccProfile.parse(badWhiteType).validatePdfxOutputProfile(),/wtpt.*XYZ/);
 const badWhiteValue=Buffer.from(valid);badWhiteValue.writeInt32BE(0,iccTagOffset(valid,"wtpt")+8);
 assert.throws(()=>IccProfile.parse(badWhiteValue).validatePdfxOutputProfile(),/wtpt.*positivos/);
 const badWhiteReserved=Buffer.from(valid);badWhiteReserved.writeUInt32BE(1,iccTagOffset(valid,"wtpt")+4);
 assert.throws(()=>IccProfile.parse(badWhiteReserved).validatePdfxOutputProfile(),/wtpt.*reservados/);
 const badDescriptionReserved=Buffer.from(valid);badDescriptionReserved.writeUInt32BE(1,iccTagOffset(valid,"desc")+4);
 assert.throws(()=>IccProfile.parse(badDescriptionReserved).validatePdfxOutputProfile(),/desc.*reservados/);
 assert.throws(()=>new PdfDocument({profile:"pdfx-1a",iccCmyk:missing}),/carece del tag obligatorio desc/);
});

test("ICC exige que el tamaño declarado coincida exactamente con el buffer", () => {
  const valid = buildSrgbProfile();
  assert.equal(IccProfile.parse(valid).space, "RGB ");

  const trailingBytes = Buffer.concat([valid, Buffer.from([0])]);
  assert.throws(
    () => IccProfile.parse(trailingBytes),
    /Tamaño ICC declarado debe coincidir exactamente/
  );

  const undersizedDeclaration = Buffer.from(valid);
  undersizedDeclaration.writeUInt32BE(valid.length - 1, 0);
  assert.throws(
    () => IccProfile.parse(undersizedDeclaration),
    /Tamaño ICC declarado debe coincidir exactamente/
  );

  const oversizedDeclaration = Buffer.from(valid);
  oversizedDeclaration.writeUInt32BE(valid.length + 1, 0);
  assert.throws(
    () => IccProfile.parse(oversizedDeclaration),
    /Tamaño ICC declarado debe coincidir exactamente/
  );
});

test("ICC rechaza matrices RGB singulares antes de permitir una conversión inestable", () => {
  const profile = buildSrgbProfile();
  const count = profile.readUInt32BE(128);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    const p = 132 + i * 12;
    entries.set(profile.toString("latin1", p, p + 4), {
      offset: profile.readUInt32BE(p + 4),
      size: profile.readUInt32BE(p + 8),
    });
  }
  const red = entries.get("rXYZ");
  const green = entries.get("gXYZ");
  assert.ok(red && green, "el fixture sRGB debe contener rXYZ y gXYZ");
  profile.copy(profile, green.offset, red.offset, red.offset + red.size);
  assert.throws(() => IccProfile.parse(profile), /matriz RGB ICC singular o numéricamente no invertible/);
});

import { toRgb, toCmyk, rgbBytesToCmyk, cmykBytesToRgb } from "../dist/color.js";

test("RGB/CMYK color conversion rejects malformed channel data", () => {
  assert.deepEqual(toRgb([12, 34, 56]), [12, 34, 56]);
  assert.deepEqual(toRgb({ c: 0, m: 0, y: 0, k: 100 }), [0, 0, 0]);
  assert.deepEqual(toCmyk({ c: 10, m: 20, y: 30, k: 40 }), [0.1, 0.2, 0.3, 0.4]);
  for (const value of [[1, 2], [1, 2, 3, 4], [-1, 0, 0], [0, 256, 0], [0, NaN, 0], [0, Infinity, 0]]) {
    assert.throws(() => toRgb(value), /RGB/);
  }
  for (const value of [
    { c: -1, m: 0, y: 0, k: 0 }, { c: 0, m: 101, y: 0, k: 0 },
    { c: 0, m: 0, y: Infinity, k: 0 }, { c: 0, m: 0, y: 0, k: NaN },
  ]) {
    assert.throws(() => toRgb(value), /CMYK/);
    assert.throws(() => toCmyk(value), /CMYK/);
  }
  assert.throws(() => rgbBytesToCmyk(new Uint8Array([1, 2])), /múltiplo de tres/);
  assert.throws(() => cmykBytesToRgb(new Uint8Array([1, 2, 3])), /múltiplo de cuatro/);
  assert.throws(() => rgbBytesToCmyk(null), /Buffer RGB/);
  assert.throws(() => cmykBytesToRgb(null), /Buffer CMYK/);
  assert.deepEqual([...rgbBytesToCmyk(new Uint8Array([255, 0, 0]))], [0, 255, 255, 0]);
  assert.deepEqual([...cmykBytesToRgb(new Uint8Array([0, 255, 255, 0]))], [255, 0, 0]);
});


test("DOCX: duplicate numbering identifiers are ignored deterministically",()=>{
 const paragraph='<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr><w:r><w:t>item</w:t></w:r></w:p>';
 const document='<w:document><w:body>'+paragraph+'</w:body></w:document>';
 const abstract=(id,fmt)=>'<w:abstractNum w:abstractNumId="'+id+'"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="'+fmt+'"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>';
 const instance=(id,abstractId,override='')=>'<w:num w:numId="'+id+'"><w:abstractNumId w:val="'+abstractId+'"/>'+override+'</w:num>';
 const label=(numbering)=>{
  const model=readDocx(zipPackage([["word/document.xml",document],["word/numbering.xml",numbering]]));
  return {text:model.blocks.find(b=>b.t==="p").spans[0].text.split("\t")[0],warnings:model.warnings};
 };
 let result=label('<w:numbering>'+abstract(0,"decimal")+abstract(0,"lowerRoman")+instance(7,0)+'</w:numbering>');
 assert.equal(result.text,"1.");
 assert.ok(result.warnings.some(w=>w.includes("abstractNumId duplicado 0")));
 result=label('<w:numbering>'+abstract(0,"decimal")+'<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%1."/></w:lvl><w:lvl w:ilvl="0"><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>'+instance(7,1)+'</w:numbering>');
 assert.equal(result.text,"i.");
 assert.ok(result.warnings.some(w=>w.includes("nivel ilvl duplicado 0")));
 result=label('<w:numbering>'+abstract(0,"decimal")+'<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>'+instance(7,0)+instance(7,1)+'</w:numbering>');
 assert.equal(result.text,"1.");
 assert.ok(result.warnings.some(w=>w.includes("numId duplicado 7")));
 const overrides='<w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"/></w:lvlOverride><w:lvlOverride w:ilvl="0"><w:startOverride w:val="9"/></w:lvlOverride>';
 result=label('<w:numbering>'+abstract(0,"decimal")+instance(7,0,overrides)+'</w:numbering>');
 assert.equal(result.text,"3.");
 assert.ok(result.warnings.some(w=>w.includes("w:lvlOverride duplicado")));
 result=label('<w:numbering>'+instance(7,99)+'</w:numbering>');
 assert.equal(result.text,"item");
 assert.ok(result.warnings.some(w=>w.includes("abstractNumId inexistente 99")));
});


test("ICC: permite tags compartidos exactamente y rechaza solapamientos parciales",()=>{
 const entry=(profile,name)=>{
  const count=profile.readUInt32BE(128);
  for(let i=0;i<count;i++){
   const p=132+i*12;
   if(profile.toString("latin1",p,p+4)===name) return p;
  }
  throw new Error("Missing ICC tag "+name);
 };
 const shared=buildSrgbProfile();
 const red=entry(shared,"rTRC"),green=entry(shared,"gTRC");
 const redOffset=shared.readUInt32BE(red+4),redSize=shared.readUInt32BE(red+8);
 const greenSize=shared.readUInt32BE(green+8);
 assert.equal(redSize,greenSize,"las TRC de fixture deben compartir tamaño");
 shared.writeUInt32BE(redOffset,green+4);
 assert.doesNotThrow(()=>IccProfile.parse(shared),"ICC permite compartir el mismo bloque completo entre tags");
 const partial=buildSrgbProfile();
 const partialRed=entry(partial,"rTRC"),partialGreen=entry(partial,"gTRC");
 partial.writeUInt32BE(partial.readUInt32BE(partialRed+4)+4,partialGreen+4);
 assert.throws(()=>IccProfile.parse(partial),/Etiquetas ICC solapadas parcialmente/);
 const duplicate=buildSrgbProfile();
 duplicate.write("rTRC",entry(duplicate,"gTRC"),"latin1");
 assert.throws(()=>IccProfile.parse(duplicate),/Etiqueta ICC duplicada: rTRC/);
});


test("ICC: rechaza firmas de etiqueta que no sean ASCII imprimible",()=>{
 const control=buildSrgbProfile();
 control[132]=0x1f;
 assert.throws(()=>IccProfile.parse(control),/cuatro caracteres ASCII imprimibles/);
 const highByte=buildSrgbProfile();
 highByte[133]=0x80;
 assert.throws(()=>IccProfile.parse(highByte),/cuatro caracteres ASCII imprimibles/);
 const deleteControl=buildSrgbProfile();
 deleteControl[132]=0x7f;
 assert.throws(()=>IccProfile.parse(deleteControl),/cuatro caracteres ASCII imprimibles/);
 const printable=buildSrgbProfile();
 printable[132]=0x20;
 assert.doesNotThrow(()=>IccProfile.parse(printable),"el espacio ASCII es imprimible");
 const printableUpper=buildSrgbProfile();
 printableUpper[132]=0x7e;
 assert.doesNotThrow(()=>IccProfile.parse(printableUpper),"la tilde ASCII es el límite superior imprimible");
});

test("PDF text strings reject malformed UTF-16 and preserve valid Unicode",()=>{
 assert.equal(pdfText("plain (text)"),"(plain \\(text\\))");
 assert.equal(pdfText("A\\B"),"(A\\\\B)");
 assert.equal(pdfText(""),"()");
 assert.equal(pdfText("A\tB"),"<feff004100090042>");
 assert.equal(pdfText("é"),"<feff00e9>");
 assert.equal(pdfText("A😀"),"<feff0041d83dde00>");
 assert.throws(()=>pdfText("\ud800"),/sustituto UTF-16 alto sin pareja/);
 assert.throws(()=>pdfText("\udc00"),/sustituto UTF-16 bajo sin pareja/);
 assert.throws(()=>pdfText("\ud800x"),/sustituto UTF-16 alto sin pareja/);
 assert.throws(()=>pdfText(null),/debe ser una cadena/);
});

test("PDF writer rejects invalid object references and identifiers", async () => {
 const { PdfWriter } = await import("../dist/pdf.js");
 const writer = new PdfWriter();
 const root = writer.add("<< /Type /Catalog >>");
 const info = writer.add("<< /Producer (test) >>");
 assert.throws(() => writer.set(0, "<< >>"), /fuera de los objetos reservados/);
 assert.throws(() => writer.set(3, "<< >>"), /fuera de los objetos reservados/);
 assert.throws(() => writer.build(0, info, Buffer.alloc(16)), /Root/);
 assert.throws(() => writer.build(root, 3, Buffer.alloc(16)), /Info/);
 assert.throws(() => writer.build(root, info, Buffer.alloc(15)), /16 bytes/);
 assert.doesNotThrow(() => writer.build(root, info, Buffer.alloc(16)));
 const mutableBody = Buffer.from("<< /Producer (stable) >>", "latin1");
 const isolated = new PdfWriter();
 const isolatedRoot = isolated.add("<< /Type /Catalog >>");
 const isolatedInfo = isolated.add(mutableBody);
 mutableBody.fill(0);
 assert.match(isolated.build(isolatedRoot, isolatedInfo, Buffer.alloc(16)).toString("latin1"), /Producer \(stable\)/);
 assert.throws(() => isolated.set(isolatedInfo, {}), /texto o Buffer/);

 // The public header version is serialized into the PDF header and must be a
 // supported token, not an arbitrary string that can inject bytes/lines.
 const versioned = new PdfWriter();
 const versionRoot = versioned.add("<< /Type /Catalog >>");
 const versionInfo = versioned.add("<< /Producer (test) >>");
 for (const version of ["1.0", "1.4", "1.7", "2.0"]) {
  versioned.version = version;
  const header = Buffer.from(`%PDF-${version}\n`, "latin1");
  assert.ok(versioned.build(versionRoot, versionInfo, Buffer.alloc(16)).subarray(0, header.length).equals(header));
 }
 for (const version of ["", "1.8", "2.1", "1.7\n%Injected", "1.7\r", "NaN", null, 1.7]) {
  versioned.version = version;
  assert.throws(() => versioned.build(versionRoot, versionInfo, Buffer.alloc(16)), /Versión PDF no válida/);
 }
});

test("ICC: mBA aplica la traslación afín de su matriz antes de la CLUT con PCS Lab",()=>{
 const build=(translation)=>{
  const profileBytes=buildGrayOutputMbaProfile();
  profileBytes.write("Lab ",20,"latin1");
  profileBytes.writeInt32BE(Math.round(translation*65536),144+68+9*4);
  // El primer canal de salida de la CLUT sigue el eje L*.
  for(let node=0;node<8;node++) profileBytes[144+172+node*4]=node>=4?255:0;
  return IccProfile.parse(profileBytes);
 };
 const neutral=build(0).fromXyz([0.2,0.4,0.6],"relative");
 const shifted=build(0.2).fromXyz([0.2,0.4,0.6],"relative");
 assert.ok(shifted[0]>neutral[0]+0.1,
  "el término de traslación de la matriz mBA debe modificar el valor PCS que recibe la CLUT");
 assert.ok(shifted.every(value=>Number.isFinite(value)&&value>=0&&value<=1),
  "la transformación mBA debe producir canales CMYK normalizados y finitos");
});

test("ICC: mBA aplica las tres traslaciones de matriz a los tres ejes PCS Lab",()=>{
 const build=(translations)=>{
  const profileBytes=buildGrayOutputMbaProfile();
  profileBytes.write("Lab ",20,"latin1");
  for(let axis=0;axis<3;axis++){
   profileBytes.writeInt32BE(Math.round(translations[axis]*65536),144+68+(9+axis)*4);
  }
  // Cada canal CLUT reproduce uno de los tres ejes de entrada PCS.
  // El orden de nodos ICC es el de la dimensión más significativa primero.
  for(let node=0;node<8;node++){
   for(let axis=0;axis<3;axis++){
    const bit=axis===0?4:axis===1?2:1;
    profileBytes[144+172+node*4+axis]=(node&bit)?255:0;
   }
  }
  return IccProfile.parse(profileBytes);
 };
 const neutral=build([0,0,0]).fromXyz([0.2,0.4,0.6],"relative");
 const translated=build([0.08,0.07,0.06]).fromXyz([0.2,0.4,0.6],"relative");
 for(let axis=0;axis<3;axis++){
  assert.ok(translated[axis]>neutral[axis]+0.03,
   `la traslación de la fila ${axis} debe afectar el eje PCS correspondiente antes de la CLUT`);
 }
 assert.ok(translated.every(value=>Number.isFinite(value)&&value>=0&&value<=1),
  "las tres traslaciones deben conservar una salida CMYK normalizada y finita");
});


test("PDF charts reject empty, malformed and non-finite data before drawing", () => {
  assert.throws(() => new PdfDocument().barChart({ data: [] }), /al menos un dato o una serie/);
  assert.throws(() => new PdfDocument().barChart({ data: [{ label: "A", value: NaN }] }), /valor numérico finito/);
  assert.throws(() => new PdfDocument().barChart({ data: [{ label: 1, value: 2 }] }), /etiqueta de texto/);
  assert.throws(() => new PdfDocument().pieChart({ data: [] }), /al menos un dato o una serie/);
  assert.throws(() => new PdfDocument().pieChart({ data: [{ label: "A", value: Infinity }] }), /valor numérico finito/);
  assert.throws(() => new PdfDocument().pieChart({ data: [{ label: "A", value: -1 }] }), /no admite valores negativos/);
  assert.throws(() => new PdfDocument().pieChart({ data: [{ label: "A", value: 0 }, { label: "B", value: 0 }] }), /al menos un valor positivo/);
  assert.throws(() => new PdfDocument().pieChart({ data: [{ label: "A", value: 1e308 }, { label: "B", value: 1e308 }] }), /suma de valores.*finita/);
  assert.throws(() => new PdfDocument().groupedBarChart({ labels: [], series: [{ name: "A", values: [] }] }), /al menos una etiqueta/);
  assert.throws(() => new PdfDocument().groupedBarChart({ labels: ["A", "B"], series: [{ name: "A", values: [1] }] }), /un valor por etiqueta/);
  assert.throws(() => new PdfDocument().groupedBarChart({ labels: ["A"], series: [{ name: "A", values: [NaN] }] }), /números finitos/);
  assert.throws(() => new PdfDocument().lineChart({ labels: ["A"], series: [] }), /al menos un dato o una serie/);
  assert.throws(() => new PdfDocument().lineChart({ labels: ["A", "B"], series: [{ name: "A", values: [1] }] }), /un valor por etiqueta/);
  assert.throws(() => new PdfDocument().lineChart({ labels: ["A"], series: [{ name: "A", values: [Infinity] }] }), /números finitos/);
});


test("PNG: sRGB explícito genera un perfil ICC utilizable en conversión CMYK",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
 const raw=Buffer.from([0,255,0,0]);
 const idat=pngChunk("IDAT",require("node:zlib").deflateSync(raw));
 const make=(...metadata)=>Buffer.concat([signature,pngChunk("IHDR",header),...metadata,idat,pngChunk("IEND")]);
 const srgb=pngChunk("sRGB",Buffer.from([1]));
 const tagged=make(srgb);
 const source=buildSrgbProfile();
 assert.deepEqual(pngInfo(tagged).icc,source);
 assert.deepEqual(decodePng(tagged).icc,source);
 const destination=buildMinimalPdfxOutputProfile(2);
 const expected=new ColorTransform(IccProfile.parse(source),IccProfile.parse(destination))
  .convertColor([1,0,0]).map(value=>Math.round(value*255));
 const doc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 doc.image(tagged,{width:72,height:72});
 const report=doc.report(),actual=findPdfImageStream(doc.toBuffer(),"/ColorSpace /CSICC");
 assert.equal(report.images[0].converted,true);
 assert.equal(report.images[0].colorSpace,"CMYK (ICCBased)");
 assert.deepEqual([...actual],expected,"PNG sRGB metadata must select the generated sRGB source profile");
 for(let intent=0;intent<=3;intent++){
  assert.ok(pngInfo(make(pngChunk("sRGB",Buffer.from([intent])))).icc);
 }
 for(const invalid of [Buffer.alloc(0),Buffer.from([4])]){
  const malformed=make(pngChunk("sRGB",invalid));
  assert.throws(()=>pngInfo(malformed),/sRGB.*intent/);
  assert.throws(()=>decodePng(malformed),/sRGB.*intent/);
 }
 const grayHeader=Buffer.from(header);grayHeader[9]=0;
 const grayRaw=Buffer.from([0,128]);
 const grayPng=Buffer.concat([signature,pngChunk("IHDR",grayHeader),srgb,pngChunk("IDAT",require("node:zlib").deflateSync(grayRaw)),pngChunk("IEND")]);
 const graySource=pngInfo(grayPng).icc;
 assert.ok(graySource);
 assert.equal(IccProfile.parse(graySource).space,"GRAY");
 const grayExpected=new ColorTransform(IccProfile.parse(graySource),IccProfile.parse(destination))
  .convertColor([128/255]).map(value=>Math.round(value*255));
 const grayDoc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 grayDoc.image(grayPng,{width:72,height:72});
 assert.deepEqual([...findPdfImageStream(grayDoc.toBuffer(),"/ColorSpace /CSICC")],grayExpected,
  "grayscale sRGB metadata must use a gray ICC source profile, not an RGB profile");
 const incompleteGamma=Buffer.alloc(4);incompleteGamma.writeUInt32BE(45455);
 const incompleteColor=make(pngChunk("gAMA",incompleteGamma));
 const warnedDoc=new PdfDocument();
 warnedDoc.image(incompleteColor,{width:72,height:72});
 assert.ok(warnedDoc.report().warnings.some(w=>w.includes("gAMA/cHRM incompletos")),
  "incomplete color metadata must remain visible as a preflight warning");
 assert.throws(()=>new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true})
  .image(incompleteColor,{width:72,height:72}),/gestión ICC estricta.*gAMA\/cHRM incompletos/);
 const gamma=Buffer.alloc(4);gamma.writeUInt32BE(45455);
 assert.match(pngInfo(make(pngChunk("gAMA",gamma))).colorWarning,/gAMA\/cHRM incompletos/);
 assert.match(decodePng(make(pngChunk("gAMA",gamma))).colorWarning,/gAMA\/cHRM incompletos/);
 assert.throws(()=>decodePng(make(pngChunk("gAMA",Buffer.alloc(4)))),/gAMA.*no nulo/);
 assert.throws(()=>decodePng(make(pngChunk("gAMA",Buffer.alloc(3)))),/gAMA/);
 const chroma=Buffer.alloc(32);
 [31270,32900,64000,33000,30000,60000,15000,6000].forEach((value,index)=>chroma.writeUInt32BE(value,index*4));
 assert.match(decodePng(make(pngChunk("cHRM",chroma))).colorWarning,/gAMA\/cHRM incompletos/);
 const srgbGamma=Buffer.alloc(4);srgbGamma.writeUInt32BE(45455);
 const knownSrgb=make(pngChunk("gAMA",srgbGamma),pngChunk("cHRM",chroma));
 assert.deepEqual(pngInfo(knownSrgb).icc,source,"the exact PNG sRGB gAMA/cHRM pair can use the generated ICC profile");
 const smpteC=Buffer.alloc(32);
 [31270,32900,63000,34000,31000,59500,15500,7000].forEach((value,index)=>smpteC.writeUInt32BE(value,index*4));
 const gammaTwo=Buffer.alloc(4);gammaTwo.writeUInt32BE(50000);
 const custom=make(pngChunk("gAMA",gammaTwo),pngChunk("cHRM",smpteC));
 const customProfile=pngInfo(custom).icc;
 assert.ok(customProfile);
 assert.equal(IccProfile.parse(customProfile).space,"RGB ");
 const customExpected=new ColorTransform(IccProfile.parse(customProfile),IccProfile.parse(destination))
  .convertColor([1,0,0]).map(value=>Math.round(value*255));
 const customDoc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 customDoc.image(custom,{width:72,height:72});
 assert.deepEqual([...findPdfImageStream(customDoc.toBuffer(),"/ColorSpace /CSICC")],customExpected,
  "non-sRGB gAMA/cHRM must use the generated matrix/TRC ICC profile for CMYK conversion");
 const customGrayHeader=Buffer.from(header);customGrayHeader[9]=0;
 const customGray=Buffer.concat([signature,pngChunk("IHDR",customGrayHeader),pngChunk("gAMA",gammaTwo),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,128]))),pngChunk("IEND")]);
 const customGrayProfile=pngInfo(customGray).icc;
 assert.equal(IccProfile.parse(customGrayProfile).space,"GRAY");
 const customGrayExpected=new ColorTransform(IccProfile.parse(customGrayProfile),IccProfile.parse(destination))
  .convertColor([128/255]).map(value=>Math.round(value*255));
 const customGrayDoc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 customGrayDoc.image(customGray,{width:72,height:72});
 assert.deepEqual([...findPdfImageStream(customGrayDoc.toBuffer(),"/ColorSpace /CSICC")],customGrayExpected,
  "grayscale gAMA must use its generated Gray ICC transfer curve for CMYK conversion");
 const invalidChroma=Buffer.from(chroma);invalidChroma.writeUInt32BE(100001,0);
 assert.throws(()=>decodePng(make(pngChunk("cHRM",invalidChroma))),/cHRM.*dominio CIE/);
 assert.throws(()=>decodePng(make(srgb,srgb)),/sRGB duplicado/);
 const late=Buffer.concat([signature,pngChunk("IHDR",header),idat,srgb,pngChunk("IEND")]);
 assert.throws(()=>pngInfo(late),/sRGB debe preceder/);
 const embedded=Buffer.concat([Buffer.from("Embedded"+String.fromCharCode(0,0),"latin1"),require("node:zlib").deflateSync(source)]);
 const both=make(srgb,pngChunk("iCCP",embedded));
 assert.deepEqual(pngInfo(both).icc,source,"iCCP must take precedence over sRGB");
 const cicpSrgb=make(pngChunk("cICP",Buffer.from([1,13,0,1])));
 assert.deepEqual(pngInfo(cicpSrgb).icc,source,"cICP BT.709+sRGB must resolve to the canonical sRGB profile");
 const p3=make(srgb,pngChunk("cICP",Buffer.from([12,13,0,1])));
 const p3Profile=pngInfo(p3).icc;
 assert.ok(p3Profile);
 assert.equal(IccProfile.parse(p3Profile).space,"RGB ");
 const cicpOverridesIcc=make(pngChunk("iCCP",embedded),pngChunk("cICP",Buffer.from([12,13,0,1])));
 assert.deepEqual(pngInfo(cicpOverridesIcc).icc,p3Profile,"cICP must take precedence over an embedded iCCP profile");
 assert.notDeepEqual(IccProfile.parse(p3Profile).toXyz([1,0,0],"relative"),IccProfile.parse(source).toXyz([1,0,0],"relative"),
  "cICP Display P3 must take precedence over a lower-priority sRGB chunk");
 const p3Expected=new ColorTransform(IccProfile.parse(p3Profile),IccProfile.parse(destination))
  .convertColor([1,0,0]).map(value=>Math.round(value*255));
 const p3Doc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 p3Doc.image(p3,{width:72,height:72});
 assert.deepEqual([...findPdfImageStream(p3Doc.toBuffer(),"/ColorSpace /CSICC")],p3Expected);
 const bt2020=make(pngChunk("cICP",Buffer.from([9,13,0,1])));
 assert.equal(IccProfile.parse(pngInfo(bt2020).icc).space,"RGB ");
 const bt709Transfer=IccProfile.parse(pngInfo(make(pngChunk("cICP",Buffer.from([1,1,0,1])))).icc);
 const srgbTransfer=IccProfile.parse(pngInfo(cicpSrgb).icc);
 assert.notDeepEqual(bt709Transfer.toXyz([0.5,0.5,0.5],"relative"),srgbTransfer.toXyz([0.5,0.5,0.5],"relative"),
  "cICP transfer 1 must use the BT.709 EOTF, not silently substitute sRGB");
 const linearTransfer=IccProfile.parse(pngInfo(make(pngChunk("cICP",Buffer.from([9,8,0,1])))).icc);
 const linearMid=linearTransfer.toXyz([0.5,0.5,0.5],"relative");
 assert.ok(Math.abs(linearMid[1]-0.5)<0.0001,"cICP transfer 8 must generate a linear RGB TRC");
 for(const [code,exponent] of [[4,2.2],[5,2.8]]) {
  const profile=IccProfile.parse(pngInfo(make(pngChunk("cICP",Buffer.from([1,code,0,1])))).icc);
  const mid=profile.toXyz([0.5,0.5,0.5],"relative");
  assert.ok(Math.abs(mid[1]-Math.pow(0.5,exponent))<0.0001,
   `cICP transfer ${code} must use the specified gamma ${exponent} TRC`);
 }
 const limitedRgb=IccProfile.parse(pngInfo(make(pngChunk("cICP",Buffer.from([1,4,0,0])))).icc);
 const limitedBlack=limitedRgb.toXyz([16/255,16/255,16/255],"relative");
 const limitedWhite=limitedRgb.toXyz([235/255,235/255,235/255],"relative");
 const limitedMid=limitedRgb.toXyz([(16+219*0.5)/255,(16+219*0.5)/255,(16+219*0.5)/255],"relative");
 assert.ok(Math.abs(limitedBlack[1])<0.0001,"limited-range cICP must map nominal black (16/255) to zero");
 assert.ok(Math.abs(limitedWhite[1]-1)<0.0001,"limited-range cICP must map nominal white (235/255) to one");
 assert.ok(Math.abs(limitedMid[1]-Math.pow(0.5,2.2))<0.0002,"limited-range cICP must expand video levels before applying its transfer curve");
 const limitedSrgb=IccProfile.parse(pngInfo(make(pngChunk("cICP",Buffer.from([1,13,0,0])))).icc);
 const limitedSrgbMid=limitedSrgb.toXyz([(16+219*0.5)/255,(16+219*0.5)/255,(16+219*0.5)/255],"relative");
 assert.ok(Math.abs(limitedSrgbMid[1]-0.21404114)<0.0002,"limited-range sRGB must not reuse the full-range canonical profile");
 for(const [fixture,pixel,label] of [
  [make(pngChunk("cICP",Buffer.from([1,1,0,1]))),[1,0,0],"BT.709"],
  [make(pngChunk("cICP",Buffer.from([9,8,0,1]))),[1,0,0],"linear"],
  [make(pngChunk("cICP",Buffer.from([1,4,0,1]))),[1,0,0],"gamma 2.2"]
 ]) {
  const profile=IccProfile.parse(pngInfo(fixture).icc);
  const expectedCmyk=new ColorTransform(profile,IccProfile.parse(destination)).convertColor(pixel)
   .map(value=>Math.round(value*255));
  const converted=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
  converted.image(fixture,{width:72,height:72});
  assert.deepEqual([...findPdfImageStream(converted.toBuffer(),"/ColorSpace /CSICC")],expectedCmyk,
   `cICP ${label} transfer must be used for strict RGB-to-CMYK conversion`);
 }
 const cicpGrayHeader=Buffer.from(header);cicpGrayHeader[9]=0;
 const grayCicp=Buffer.concat([signature,pngChunk("IHDR",cicpGrayHeader),pngChunk("cICP",Buffer.from([1,1,0,1])),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,128]))),pngChunk("IEND")]);
 assert.equal(IccProfile.parse(pngInfo(grayCicp).icc).space,"GRAY","grayscale cICP must produce a Gray profile");
 const grayMid=IccProfile.parse(pngInfo(grayCicp).icc).toXyz([0.5],"relative");
 assert.ok(grayMid[1] < 0.5,"grayscale cICP BT.709 transfer must use its own nonlinear TRC");
 const grayLimitedHeader=Buffer.from(header);grayLimitedHeader[9]=0;
 const grayLimited=Buffer.concat([signature,pngChunk("IHDR",grayLimitedHeader),pngChunk("cICP",Buffer.from([1,1,0,0])),pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,128]))),pngChunk("IEND")]);
 const grayLimitedProfile=IccProfile.parse(pngInfo(grayLimited).icc);
 assert.ok(Math.abs(grayLimitedProfile.toXyz([16/255],"relative")[1])<0.0001,"limited-range Gray cICP must map nominal black to zero");
 assert.ok(Math.abs(grayLimitedProfile.toXyz([235/255],"relative")[1]-1)<0.0001,"limited-range Gray cICP must map nominal white to one");
 for(const unsupported of [Buffer.from([9,16,0,1]),Buffer.from([1,1,0,2]),Buffer.from([1,13,1,1]),Buffer.from([1,16,0,1])]) {
  assert.throws(()=>decodePng(make(pngChunk("cICP",unsupported))),/cICP no compatible/);
 }
});


test("PNG: el intent sRGB gobierna la transformación ICC y respeta cICP/iCCP",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
 const idat=pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,255,0,0])));
 const make=(...metadata)=>Buffer.concat([signature,pngChunk("IHDR",header),...metadata,idat,pngChunk("IEND")]);
 const source=buildSrgbProfile(),destination=buildMinimalPdfxOutputProfile(2);
 for(const [tag,value] of [["B2A0",24],["B2A1",112],["B2A2",224]]){
  const offset=iccTagOffset(destination,tag)+48+3*256;
  destination.fill(value,offset,offset+32);
 }
 const mappings=[[0,"perceptual"],[1,"relative"],[2,"saturation"],[3,"absolute"]];
 const doc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 const expected=[];
 for(const [code,intent] of mappings){
  const fixture=make(pngChunk("sRGB",Buffer.from([code])));
  assert.equal(pngInfo(fixture).renderingIntent,intent,"pngInfo sRGB intent " + code);
  assert.equal(decodePng(fixture).renderingIntent,intent,"decodePng sRGB intent " + code);
  expected.push(new ColorTransform(
   IccProfile.parse(source),IccProfile.parse(destination),
   {intent,blackPointCompensation:intent==="relative"},
  ).convertColor([1,0,0]).map(value=>Math.round(value*255)));
  doc.image(fixture,{width:72,height:72});
 }
 const pdf=doc.toBuffer();
 assert.equal(doc.report().images.length,4,"different PNG intents must remain independently transformed");
 expected.forEach((bytes,index)=>assert.deepEqual(
  [...findPdfImageStream(pdf,"/ColorSpace /CSICC",index)],bytes,
  "PNG sRGB rendering intent " + mappings[index][1] + " must select the matching ICC transform",
 ));
 assert.notDeepEqual(expected[0],expected[2],"perceptual and saturation fixtures must exercise distinct B2A LUTs");
 const embedded=Buffer.concat([
  Buffer.from("Embedded"+String.fromCharCode(0,0),"latin1"),
  require("node:zlib").deflateSync(source),
 ]);
 const srgbSaturation=pngChunk("sRGB",Buffer.from([2]));
 const iccpWins=make(srgbSaturation,pngChunk("iCCP",embedded));
 assert.deepEqual(pngInfo(iccpWins).icc,source);
 assert.equal(pngInfo(iccpWins).renderingIntent,undefined,"lower-priority sRGB intent must not override iCCP");
 assert.equal(decodePng(iccpWins).renderingIntent,undefined);
 const cicpWins=make(srgbSaturation,pngChunk("cICP",Buffer.from([1,13,0,1])));
 assert.equal(pngInfo(cicpWins).renderingIntent,undefined,"cICP precedence must suppress lower-priority sRGB intent");
 assert.equal(decodePng(cicpWins).renderingIntent,undefined);
 const cicpOverIccp=make(pngChunk("iCCP",embedded),pngChunk("cICP",Buffer.from([12,13,0,1])));
 assert.equal(pngInfo(cicpOverIccp).renderingIntent,undefined,"cICP over iCCP must not inherit an inactive sRGB intent");
});

test("PNG: rechaza bytes sobrantes después del flujo zlib IDAT y acepta IDAT fragmentado",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
 const raw=Buffer.from([0,255,0,0]);
 const compressed=require("node:zlib").deflateSync(raw);
 const make=(parts)=>Buffer.concat([signature,pngChunk("IHDR",header),...parts.map(part=>pngChunk("IDAT",part)),pngChunk("IEND")]);
 const trailing=make([Buffer.concat([compressed,Buffer.from([0xde,0xad,0xbe,0xef])])]);
 assert.throws(()=>decodePng(trailing),/datos sobrantes.*IDAT/,
  "el decoder no debe ignorar bytes fuera del flujo zlib declarado");
 const secondStream=make([Buffer.concat([compressed,require("node:zlib").deflateSync(Buffer.alloc(0))])]);
 assert.throws(()=>decodePng(secondStream),/datos sobrantes.*IDAT/,
  "un segundo flujo zlib concatenado no pertenece al único datastream PNG");
 const split=make([compressed.subarray(0,2),compressed.subarray(2)]);
 assert.deepEqual([...decodePng(split).data],[255,0,0],
  "fragmentar un único flujo zlib entre varios chunks IDAT sigue siendo válido");
});

test("PNG: valida la estructura y unidad del chunk pHYs",()=>{
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
 const image=pngChunk("IDAT",require("node:zlib").deflateSync(Buffer.from([0,255,0,0])));
 const make=(phys)=>Buffer.concat([signature,pngChunk("IHDR",header),pngChunk("pHYs",phys),image,pngChunk("IEND")]);
 const metric=Buffer.alloc(9);metric.writeUInt32BE(3780,0);metric.writeUInt32BE(3780,4);metric[8]=1;
 assert.equal(pngInfo(make(metric)).dpi,96);
 assert.equal(decodePng(make(metric)).dpi,96);
 const unknownUnit=Buffer.from(metric);unknownUnit[8]=2;
 assert.throws(()=>pngInfo(make(unknownUnit)),/pHYs.*unidad válida/);
 assert.throws(()=>decodePng(make(unknownUnit)),/pHYs.*unidad válida/);
 const short=Buffer.alloc(8);
 assert.throws(()=>pngInfo(make(short)),/pHYs.*9 bytes/);
 assert.throws(()=>decodePng(make(short)),/pHYs.*9 bytes/);
 const unitless=Buffer.from(metric);unitless[8]=0;
 assert.equal(pngInfo(make(unitless)).dpi,null);
 assert.equal(decodePng(make(unitless)).dpi,null);
});


test("ICC BPC: CMYK source and destination black use the K-only endpoint",()=>{
 const source=IccProfile.parse(buildMinimalPdfxOutputProfile());
 const destination=IccProfile.parse(buildMinimalPdfxOutputProfile());
 const sourceToXyz=source.toXyz.bind(source);
 const destinationToXyz=destination.toXyz.bind(destination);
 let sourceBlack=null,destinationBlack=null;
 source.toXyz=(values,intent)=>{
  if(sourceBlack===null) sourceBlack=[...values];
  return sourceToXyz(values,intent);
 };
 destination.toXyz=(values,intent)=>{
  if(destinationBlack===null) destinationBlack=[...values];
  return destinationToXyz(values,intent);
 };
 new ColorTransform(source,destination,{
  intent:"relative",blackPointCompensation:true,
 });
 assert.deepEqual(sourceBlack,[0,0,0,1],
  "CMYK source BPC must probe 100% K, not 400% total ink");
 assert.deepEqual(destinationBlack,[0,0,0,1],
  "CMYK destination BPC must probe 100% K, not 400% total ink");
});


test("ICC: 4D CLUT interpolation preserves affine channels on asymmetric grids",()=>{
 const grid=[3,4,5,6],outCh=3,data=[];
 for(let a=0;a<grid[0];a++) for(let b=0;b<grid[1];b++)
  for(let c=0;c<grid[2];c++) for(let d=0;d<grid[3];d++) {
   const x=a/(grid[0]-1),y=b/(grid[1]-1),z=c/(grid[2]-1),w=d/(grid[3]-1);
   data.push(
    0.03*x+0.07*y+0.11*z+0.17*w,
    0.8-0.2*x+0.1*y+0.05*z+0.03*w,
    0.1+0.05*x+0.12*y+0.07*z+0.2*w,
   );
  }
 const clut=new Clut(grid,outCh,new Float32Array(data));
 const output=new Float64Array(outCh);
 const cases=[[0.37,0.62,0.21,0.83],[1,0,0.5,1],[0,1,1,0]];
 for(const [x,y,z,w] of cases) {
  clut.eval([x,y,z,w],output);
  const expected=[
   0.03*x+0.07*y+0.11*z+0.17*w,
   0.8-0.2*x+0.1*y+0.05*z+0.03*w,
   0.1+0.05*x+0.12*y+0.07*z+0.2*w,
  ];
  expected.forEach((value,index)=>assert.ok(Math.abs(output[index]-value)<2e-7,
   `4D asymmetric CLUT channel ${index} at [${x},${y},${z},${w}]: ${output[index]} vs ${value}`));
 }
});


test("CMYK image TAC conservatively retains partially transparent ink coverage",()=>{
 const partialAlpha=tinyPng({width:1,height:1,colorType:6,
  raw:Buffer.from([0,0,0,0,128])});
 const opaque=tinyPng({width:1,height:1,colorType:6,
  raw:Buffer.from([0,0,0,0,255])});
 const options={profile:"cmyk",iccCmyk:buildMinimalPdfxOutputProfile(2)};
 const partialDoc=new PdfDocument(options);partialDoc.image(partialAlpha,{width:72,height:72});
 const opaqueDoc=new PdfDocument(options);opaqueDoc.image(opaque,{width:72,height:72});
 assert.equal(partialDoc.report().images[0].tac,opaqueDoc.report().images[0].tac,
  "partially transparent CMYK pixels remain conservatively counted rather than being silently reduced by alpha");
 assert.equal(partialDoc.report().images[0].hasAlpha,true,
  "the PDF must retain partial alpha through its soft mask");
});


test("ICC: mBA B2A interpolates each CMYK channel from the PCS CLUT",()=>{
 const profileBytes=buildGrayOutputMbaProfile();
 // The 2x2x2 CLUT is affine on each PCS axis. Its four output channels
 // deliberately differ so a channel-order or stride regression is visible.
 for(let node=0;node<8;node++){
  const x=(node&4)?1:0,y=(node&2)?1:0,z=(node&1)?1:0;
  const outputs=[x,y,z,(x+y+z)/3];
  outputs.forEach((value,channel)=>{
   profileBytes[144+172+node*4+channel]=Math.round(value*255);
  });
 }
 const profile=IccProfile.parse(profileBytes);
 const pcs=[0.2,0.4,0.6];
 const device=profile.fromXyz(pcs,"relative");
 // ICC XYZ16 PCS encoding uses 1.15 fixed-point: normalized values are
 // scaled by 32768/65535 before entering the CLUT.
 const encoded=pcs.map(value=>value*32768/65535);
 const expected=[encoded[0],encoded[1],encoded[2],(encoded[0]+encoded[1]+encoded[2])/3];
 assert.equal(device.length,4,"B2A output must retain all four CMYK device channels");
 expected.forEach((value,channel)=>assert.ok(Math.abs(device[channel]-value)<0.006,
  `CMYK channel ${channel} must interpolate its own CLUT output samples`));
 assert.ok(device.every(value=>Number.isFinite(value)&&value>=0&&value<=1));
});


test("PDF/X: RGB vector serialization uses a CMYK output profile with an mBA B2A transform",()=>{
 const output=buildMinimalPdfxOutputProfile(2);
 const mBA=Buffer.alloc(252);
 mBA.write("mBA ",0,"latin1");mBA[8]=3;mBA[9]=4;
 mBA.writeUInt32BE(32,12);mBA.writeUInt32BE(68,16);mBA.writeUInt32BE(116,20);
 mBA.writeUInt32BE(152,24);mBA.writeUInt32BE(204,28);
 const curve=offset=>{mBA.write("curv",offset,"latin1");mBA.writeUInt32BE(0,offset+8);};
 for(let channel=0;channel<3;channel++)curve(32+channel*12);
 [1,0,0,0,1,0,0,0,1,0,0,0].forEach((value,index)=>mBA.writeInt32BE(value*65536,68+index*4));
 for(let channel=0;channel<3;channel++)curve(116+channel*12);
 mBA[152]=2;mBA[153]=2;mBA[154]=2;mBA[168]=1;
 for(let node=0;node<8;node++){
  const x=(node&4)?1:0,y=(node&2)?1:0,z=(node&1)?1:0;
  [x,y,z,(x+y+z)/3].forEach((value,channel)=>{mBA[172+node*4+channel]=Math.round(value*255);});
 }
 for(let channel=0;channel<4;channel++)curve(204+channel*12);
 // Replace only B2A0 while rebuilding the tag directory with aligned,
 // non-overlapping payloads; all other validated PDF/X tags remain intact.
 const count=output.readUInt32BE(128),entries=[];
 for(let index=0;index<count;index++){
  const entry=132+index*12,name=output.toString("latin1",entry,entry+4);
  const offset=output.readUInt32BE(entry+4),size=output.readUInt32BE(entry+8);
  entries.push({name,data:name==="B2A0"?mBA:Buffer.from(output.subarray(offset,offset+size))});
 }
 let cursor=132+count*12;
 for(const entry of entries){entry.offset=cursor;entry.size=entry.data.length;cursor+=(entry.size+3)&~3;}
 const rebuilt=Buffer.alloc(cursor);output.copy(rebuilt,0,0,128);
 rebuilt.writeUInt32BE(cursor,0);rebuilt.writeUInt32BE(count,128);
 entries.forEach((entry,index)=>{
  const p=132+index*12;rebuilt.write(entry.name,p,"latin1");
  rebuilt.writeUInt32BE(entry.offset,p+4);rebuilt.writeUInt32BE(entry.size,p+8);
  entry.data.copy(rebuilt,entry.offset);
 });
 const source=IccProfile.parse(buildSrgbProfile()),destination=IccProfile.parse(rebuilt);
 const expected=new ColorTransform(source,destination,{intent:"relative",blackPointCompensation:true})
  .convertColor([1,0,0]);
 const doc=new PdfDocument({profile:"pdfx-4",iccCmyk:rebuilt,outputConditionIdentifier:"mBA B2A integration test",compress:false});
 doc.rect(10,10,30,20,{fill:"#ff0000"});
 const pdf=doc.toBuffer().toString("latin1");
 const match=pdf.match(/([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) k/);
 assert.ok(match,"PDF/X vector fill must be serialized as a four-channel CMYK operator");
 match.slice(1).map(Number).forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<=0.001,
  "PDF/X CMYK channel "+index+" must match the output profile's mBA B2A transform"));
 assert.match(pdf,/\/S \/GTS_PDFX/,"the output ICC profile must be embedded as a PDF/X OutputIntent");
});


test("DOCX: pagination field names are exact and unsupported lookalikes retain cached values", () => {
 const documentXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
  '<w:p><w:fldSimple w:instr="page \\* MERGEFORMAT"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p>'+
  '<w:p><w:fldSimple w:instr="nUmPaGeS"><w:r><w:t>3</w:t></w:r></w:fldSimple></w:p>'+
  '<w:p><w:fldSimple w:instr="PAGECOUNT"><w:r><w:t>cached page count</w:t></w:r></w:fldSimple></w:p>'+
  '<w:p><w:fldSimple w:instr="NUMPAGESX"><w:r><w:t>cached extended count</w:t></w:r></w:fldSimple></w:p>'+
  '<w:p><w:fldSimple w:instr="PAGEREF target \\h"><w:r><w:t>cached reference</w:t></w:r></w:fldSimple></w:p>'+
  '</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",documentXml]]));
 const paragraphs=model.blocks.filter(block=>block.t==="p");
 const value=paragraph=>paragraph.spans.map(span=>span.text).join("");
 assert.deepEqual(paragraphs.map(value),[
  "\uE000",
  "\uE001",
  "cached page count",
  "cached extended count",
  "cached reference",
 ]);
});


test("DOCX: conserva y dibuja tablas en encabezados y pies", () => {
 const documentXml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'+
  '<w:p><w:r><w:t>Body content</w:t></w:r></w:p>'+
  '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/></w:sectPr>'+
  '</w:body></w:document>';
 const relationships='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  '<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'+
  '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'+
  '</Relationships>';
 const table=(value)=>'<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>'+value+'</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
 const headerXml='<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Header paragraph</w:t></w:r></w:p>'+table('Header table cell')+'</w:hdr>';
 const footerXml='<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Footer paragraph</w:t></w:r></w:p>'+table('Footer table cell')+'</w:ftr>';
 const model=readDocx(zipPackage([
  ["word/document.xml",documentXml],
  ["word/_rels/document.xml.rels",relationships],
  ["word/header1.xml",headerXml],
  ["word/footer1.xml",footerXml],
 ]));
 assert.ok(model.header.some(block=>block.t==="tbl"),"header tables must be retained in the document model");
 assert.ok(model.footer.some(block=>block.t==="tbl"),"footer tables must be retained in the document model");
 const fonts={regular:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),bold:readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")};
 const renderedModel=readDocx(zipPackage([
  ["word/document.xml",documentXml],
  ["word/_rels/document.xml.rels",relationships],
  ["word/header1.xml",headerXml],
  ["word/footer1.xml",footerXml],
 ]));
 const doc=new PdfDocument({compress:false,fonts});
 const prepared=[];
 const originalPrepare=doc.prepareParagraph.bind(doc);
 doc.prepareParagraph=(spans,...args)=>{
  prepared.push(spans.map(span=>span.text).join(""));
  return originalPrepare(spans,...args);
 };
 renderDocx(doc,renderedModel);
 const pdf=doc.toBuffer();
 assert.ok(prepared.some(line=>line.includes("Header table cell")),"header table cell text must reach PDF layout");
 assert.ok(prepared.some(line=>line.includes("Footer table cell")),"footer table cell text must reach PDF layout");
 assert.ok(pdf.length>500,"header and footer table content must produce a PDF");
});

test("DOCX: resolves PAGE and NUMPAGES dynamically in headers while preserving body fallback", () => {
 const documentXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'+
  '<w:p><w:r><w:t>Body text</w:t></w:r></w:p>'+
  '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/></w:sectPr>'+
  '</w:body></w:document>';
 const relationships='<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  '<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'+
  '</Relationships>';
 const headerXml='<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
  '<w:p><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p>'+
  '<w:p><w:fldSimple w:instr="NUMPAGES"><w:r><w:t>2</w:t></w:r></w:fldSimple></w:p>'+
  '</w:hdr>';
 const model=readDocx(zipPackage([
  ["word/document.xml",documentXml],
  ["word/_rels/document.xml.rels",relationships],
  ["word/header1.xml",headerXml],
 ]));
 const value=paragraph=>paragraph.spans.map(span=>span.text).join("");
 const headerParagraphs=model.header.filter(block=>block.t==="p");
 assert.equal(value(headerParagraphs[0]),String.fromCharCode(0xe000));
 assert.equal(value(headerParagraphs[1]),String.fromCharCode(0xe001));
 assert.equal(value(model.blocks.find(block=>block.t==="p")),"Body text");
 assert.equal(model.warnings.length,0,"dynamic header fields must not report a body fallback");
});



test("PDF/X: RGB PNG image serialization uses a CMYK output profile with an mft2 B2A transform",()=>{
 const output=buildMinimalPdfxOutputProfile(2);
 const grid=5,values=[];
 for(let x=0;x<grid;x++) for(let y=0;y<grid;y++) for(let z=0;z<grid;z++){
  const a=x/(grid-1),b=y/(grid-1),d=z/(grid-1);
  values.push(a,b,d,(a+2*b+3*d)/6);
 }
 const b2a=buildMft2Tag(3,4,grid,values);
 const count=output.readUInt32BE(128),entries=[];
 for(let index=0;index<count;index++){
  const record=132+index*12,name=output.toString("latin1",record,record+4);
  const offset=output.readUInt32BE(record+4),size=output.readUInt32BE(record+8);
  entries.push({name,data:name==="B2A0"?b2a:Buffer.from(output.subarray(offset,offset+size))});
 }
 let cursor=132+count*12;
 for(const entry of entries){entry.offset=cursor;entry.size=entry.data.length;cursor+=(entry.size+3)&~3;}
 const rebuilt=Buffer.alloc(cursor);output.copy(rebuilt,0,0,128);
 rebuilt.writeUInt32BE(cursor,0);rebuilt.writeUInt32BE(count,128);
 entries.forEach((entry,index)=>{
  const record=132+index*12;rebuilt.write(entry.name,record,"latin1");
  rebuilt.writeUInt32BE(entry.offset,record+4);rebuilt.writeUInt32BE(entry.size,record+8);
  entry.data.copy(rebuilt,entry.offset);
 });
 const source=buildSrgbProfile();
 const expected=new ColorTransform(
  IccProfile.parse(source),IccProfile.parse(rebuilt),
  {intent:"relative",blackPointCompensation:true},
 ).convertColor([1,0,0]).map(value=>Math.round(value*255));
 const png=tinyPng({width:1,height:1,colorType:2,raw:Buffer.from([0,255,0,0]),icc:source});
 const doc=new PdfDocument({
  profile:"pdfx-4",iccCmyk:rebuilt,outputConditionIdentifier:"mft2 B2A raster integration test",
  colorManagement:{rgbProfile:source},compress:false,
 });
 doc.image(png,{width:72,height:72});
 const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
 assert.equal(report.images[0].colorSpace,"CMYK",
  "PDF/X uses DeviceCMYK image samples interpreted under its CMYK OutputIntent");
 assert.equal(report.images[0].converted,true);
 const colorSpaceAt=latin.indexOf("/ColorSpace /DeviceCMYK");
 assert.notEqual(colorSpaceAt,-1,"PDF/X raster must serialize transformed CMYK samples as DeviceCMYK under the OutputIntent");
 const dictStart=latin.lastIndexOf("<<",colorSpaceAt),streamAt=latin.indexOf("stream\n",colorSpaceAt);
 assert.ok(dictStart>=0&&streamAt>colorSpaceAt,"PDF/X raster must contain an image stream dictionary");
 const length=Number(/\/Length (\d+)/.exec(latin.slice(dictStart,streamAt))?.[1]);
 assert.ok(Number.isSafeInteger(length)&&length>0);
 const actual=inflateSync(pdf.subarray(streamAt+7,streamAt+7+length));
 assert.deepEqual([...actual],expected,
  "PDF/X CMYK image samples must equal the RGB-to-output mft2 B2A transform");
 assert.ok(latin.includes("/S /GTS_PDFX"),"PDF/X raster must retain its CMYK OutputIntent");
});


test("PDF/X: mft2 B2A converts RGB/RGBA/Gray PNGs with profile-specific transparency handling",()=>{
 const output=buildMinimalPdfxOutputProfile(2),grid=5,values=[];
 for(let x=0;x<grid;x++) for(let y=0;y<grid;y++) for(let z=0;z<grid;z++){
  const a=x/(grid-1),b=y/(grid-1),d=z/(grid-1);
  values.push(a,b,d,(a+2*b+3*d)/6);
 }
 const b2a=buildMft2Tag(3,4,grid,values);
 const count=output.readUInt32BE(128),entries=[];
 for(let index=0;index<count;index++){
  const record=132+index*12,name=output.toString("latin1",record,record+4);
  const offset=output.readUInt32BE(record+4),size=output.readUInt32BE(record+8);
  entries.push({name,data:name==="B2A0"?b2a:Buffer.from(output.subarray(offset,offset+size))});
 }
 let cursor=132+count*12;
 for(const entry of entries){entry.offset=cursor;entry.size=entry.data.length;cursor+=(entry.size+3)&~3;}
 const rebuilt=Buffer.alloc(cursor);output.copy(rebuilt,0,0,128);
 rebuilt.writeUInt32BE(cursor,0);rebuilt.writeUInt32BE(count,128);
 entries.forEach((entry,index)=>{
  const record=132+index*12;rebuilt.write(entry.name,record,"latin1");
  rebuilt.writeUInt32BE(entry.offset,record+4);rebuilt.writeUInt32BE(entry.size,record+8);
  entry.data.copy(rebuilt,entry.offset);
 });
 const source=buildSrgbProfile();
 const expected=new ColorTransform(
  IccProfile.parse(source),IccProfile.parse(rebuilt),
  {intent:"relative",blackPointCompensation:true},
 ).convertColor([1,0,0]).map(value=>Math.round(value*255));
 const png=tinyPng({width:1,height:1,colorType:6,raw:Buffer.from([0,255,0,0,128]),icc:source});
 const doc=new PdfDocument({
  profile:"pdfx-4",iccCmyk:rebuilt,outputConditionIdentifier:"mft2 B2A alpha integration test",
  colorManagement:{rgbProfile:source},compress:false,
 });
 doc.image(png,{width:72,height:72});
 const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
 assert.equal(report.images[0].colorSpace,"CMYK");
 assert.equal(report.images[0].converted,true);
 assert.equal(report.images[0].hasAlpha,true,"PDF/X-4 must preserve supported PNG alpha as a soft mask");
 assert.ok(latin.includes("/SMask"),"the CMYK image XObject must reference its alpha soft mask");
 assert.deepEqual([...findPdfImageStream(pdf,"/ColorSpace /DeviceCMYK")],expected,
  "the color image must contain actual mft2 B2A-converted CMYK bytes");
 assert.deepEqual([...findPdfImageStream(pdf,"/ColorSpace /DeviceGray")],[128],
  "the soft mask must preserve the source alpha sample independently of CMYK conversion");
 assert.ok(latin.includes("/S /GTS_PDFX"),"the PDF/X-4 OutputIntent must remain present");

 // PDF/X-1a and PDF/X-3 do not permit live transparency: flatten against white
 // before applying the same destination ICC transform.
 const flattenedExpected=new ColorTransform(
  IccProfile.parse(source),IccProfile.parse(rebuilt),
  {intent:"relative",blackPointCompensation:true},
 ).convertColor([1,127/255,127/255]).map(value=>Math.round(value*255));
 for(const profile of ["pdfx-1a","pdfx-3"]){
  const flatDoc=new PdfDocument({
   profile,iccCmyk:rebuilt,outputConditionIdentifier:profile+" mft2 alpha flatten test",
   colorManagement:{rgbProfile:source},compress:false,
  });
  flatDoc.image(png,{width:72,height:72});
  const flatReport=flatDoc.report(),flatPdf=flatDoc.toBuffer(),flatLatin=flatPdf.toString("latin1");
  assert.equal(flatReport.images[0].colorSpace,"CMYK");
  assert.equal(flatReport.images[0].converted,true);
  assert.equal(flatReport.images[0].hasAlpha,false,profile+" must flatten alpha instead of retaining a soft mask");
  assert.ok(!flatLatin.includes("/SMask"),profile+" must not serialize a soft mask");
  assert.deepEqual([...findPdfImageStream(flatPdf,"/ColorSpace /DeviceCMYK")],flattenedExpected,
   profile+" must flatten RGBA over white before the output-profile B2A conversion");
  assert.ok(flatLatin.includes("/S /GTS_PDFX"),profile+" must retain its PDF/X OutputIntent");
 }

 // A tagged grayscale PNG must use its Gray source profile, then the same
 // CMYK output-profile B2A transform rather than bypassing color management.
 const graySource=buildGrayProfile();
 const grayExpected=new ColorTransform(
  IccProfile.parse(graySource),IccProfile.parse(rebuilt),
  {intent:"relative",blackPointCompensation:true},
 ).convertColor([128/255]).map(value=>Math.round(value*255));
 const grayPng=tinyPng({width:1,height:1,colorType:0,raw:Buffer.from([0,128]),icc:graySource});
 const grayDoc=new PdfDocument({
  profile:"pdfx-4",iccCmyk:rebuilt,outputConditionIdentifier:"mft2 B2A Gray raster integration test",
  compress:false,
 });
 grayDoc.image(grayPng,{width:72,height:72});
 const grayReport=grayDoc.report(),grayPdf=grayDoc.toBuffer(),grayLatin=grayPdf.toString("latin1");
 assert.equal(grayReport.images[0].colorSpace,"CMYK");
 assert.equal(grayReport.images[0].converted,true);
 assert.deepEqual([...findPdfImageStream(grayPdf,"/ColorSpace /DeviceCMYK")],grayExpected,
  "Gray samples must pass through the embedded Gray profile and destination mft2 B2A transform");
 assert.ok(grayLatin.includes("/S /GTS_PDFX"),"the grayscale PDF/X-4 OutputIntent must remain present");
});



test("PDF/X-1a/3/4: RGB JPEG with embedded ICC converts to CMYK mft2 B2A OutputIntent",()=>{
 const sourceProfile=buildSrgbProfile();
 const output=buildMinimalPdfxOutputProfile(2),grid=5,values=[];
 for(let x=0;x<grid;x++) for(let y=0;y<grid;y++) for(let z=0;z<grid;z++){
  const a=x/(grid-1),b=y/(grid-1),d=z/(grid-1);
  values.push(a,b,d,(a+2*b+3*d)/6);
 }
 const b2a=buildMft2Tag(3,4,grid,values);
 const count=output.readUInt32BE(128),entries=[];
 for(let index=0;index<count;index++){
  const record=132+index*12,name=output.toString("latin1",record,record+4);
  const offset=output.readUInt32BE(record+4),size=output.readUInt32BE(record+8);
  entries.push({name,data:name==="B2A0"?b2a:Buffer.from(output.subarray(offset,offset+size))});
 }
 let cursor=132+count*12;
 for(const entry of entries){entry.offset=cursor;entry.size=entry.data.length;cursor+=(entry.size+3)&~3;}
 const destinationProfile=Buffer.alloc(cursor);output.copy(destinationProfile,0,0,128);
 destinationProfile.writeUInt32BE(cursor,0);destinationProfile.writeUInt32BE(count,128);
 entries.forEach((entry,index)=>{
  const record=132+index*12;destinationProfile.write(entry.name,record,"latin1");
  destinationProfile.writeUInt32BE(entry.offset,record+4);destinationProfile.writeUInt32BE(entry.size,record+8);
  entry.data.copy(destinationProfile,entry.offset);
 });
 const split=Math.floor(sourceProfile.length/2);
 const part1=sourceProfile.subarray(0,split),part2=sourceProfile.subarray(split);
 // El parser debe reconstruir ICC APP2 aunque los fragmentos lleguen fuera de orden.
 const jpegWithPart2=insertJpegSegmentBeforeSos(tinyRgbDecodableJpeg(),0xe2,Buffer.concat([
  Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([2,2]),part2,
 ]));
 const jpeg=insertJpegSegmentBeforeSos(jpegWithPart2,0xe2,Buffer.concat([
  Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,2]),part1,
 ]));
 const info=jpegInfo(jpeg);
 assert.equal(info.components,3);
 assert.deepEqual(info.icc,sourceProfile);
 const decoded=decodeJpeg(jpeg);
 assert.equal(decoded.components,3);
 const expected=new ColorTransform(
  IccProfile.parse(sourceProfile),IccProfile.parse(destinationProfile),
  {intent:"relative",blackPointCompensation:true},
 ).convertBytes(decoded.data);
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  const doc=new PdfDocument({
   profile,iccCmyk:destinationProfile,
   outputConditionIdentifier:"RGB JPEG mft2 B2A "+profile+" integration test",
   colorManagement:{rgbProfile:sourceProfile},compress:false,
  });
  doc.image(jpeg,{width:72,height:72});
  const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
  assert.equal(report.images[0].colorSpace,"CMYK",profile);
  assert.equal(report.images[0].converted,true,profile);
  assert.deepEqual([...findPdfImageStream(pdf,"/ColorSpace /DeviceCMYK")],[...expected],
   profile+" must transform decoded RGB JPEG samples through the embedded source ICC and destination mft2 B2A LUT");
  assert.ok(latin.includes("/S /GTS_PDFX"),profile+" must retain its OutputIntent");
 }
});

test("PDF/X-1a/3/4: Gray JPEG with embedded ICC converts to CMYK mft2 B2A OutputIntent",()=>{
 const sourceProfile=buildGrayLutProfile();
 const output=buildMinimalPdfxOutputProfile(2),grid=5,values=[];
 for(let x=0;x<grid;x++) for(let y=0;y<grid;y++) for(let z=0;z<grid;z++){
  const a=x/(grid-1),b=y/(grid-1),d=z/(grid-1);
  values.push(a,b,d,(a+2*b+3*d)/6);
 }
 const b2a=buildMft2Tag(3,4,grid,values);
 const count=output.readUInt32BE(128),entries=[];
 for(let index=0;index<count;index++){
  const record=132+index*12,name=output.toString("latin1",record,record+4);
  const offset=output.readUInt32BE(record+4),size=output.readUInt32BE(record+8);
  entries.push({name,data:name==="B2A0"?b2a:Buffer.from(output.subarray(offset,offset+size))});
 }
 let cursor=132+count*12;
 for(const entry of entries){entry.offset=cursor;entry.size=entry.data.length;cursor+=(entry.size+3)&~3;}
 const destinationProfile=Buffer.alloc(cursor);output.copy(destinationProfile,0,0,128);
 destinationProfile.writeUInt32BE(cursor,0);destinationProfile.writeUInt32BE(count,128);
 entries.forEach((entry,index)=>{
  const record=132+index*12;destinationProfile.write(entry.name,record,"latin1");
  destinationProfile.writeUInt32BE(entry.offset,record+4);destinationProfile.writeUInt32BE(entry.size,record+8);
  entry.data.copy(destinationProfile,entry.offset);
 });
 const jpeg=insertJpegSegmentBeforeSos(tinyDecodableJpeg(),0xe2,Buffer.concat([
  Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,1]),sourceProfile,
 ]));
 const decoded=decodeJpeg(jpeg);
 const expected=new ColorTransform(
  IccProfile.parse(sourceProfile),IccProfile.parse(destinationProfile),
  {intent:"relative",blackPointCompensation:true},
 ).convertBytes(decoded.data);
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  const doc=new PdfDocument({
   profile,iccCmyk:destinationProfile,
   outputConditionIdentifier:"Gray JPEG mft2 B2A "+profile+" integration test",
   colorManagement:{grayProfile:sourceProfile},compress:false,
  });
  doc.image(jpeg,{width:72,height:72});
  const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
  assert.equal(report.images[0].colorSpace,"CMYK",profile);
  assert.equal(report.images[0].converted,true,profile);
  assert.deepEqual([...findPdfImageStream(pdf,"/ColorSpace /DeviceCMYK")],[...expected],
   profile+" must convert decoded Gray JPEG samples through source and destination ICC profiles");
  assert.ok(latin.includes("/S /GTS_PDFX"),profile+" must retain its OutputIntent");
 }
});

test("PDF/X-1a/3/4: CMYK JPEG with embedded source ICC converts to mft2 B2A OutputIntent",()=>{
 const sourceProfile=buildMinimalPdfxOutputProfile(2);
 const output=buildMinimalPdfxOutputProfile(2),grid=5,values=[];
 for(let x=0;x<grid;x++) for(let y=0;y<grid;y++) for(let z=0;z<grid;z++){
  const a=x/(grid-1),b=y/(grid-1),d=z/(grid-1);
  values.push(a,b,d,(a+2*b+3*d)/6);
 }
 const b2a=buildMft2Tag(3,4,grid,values);
 const count=output.readUInt32BE(128),entries=[];
 for(let index=0;index<count;index++){
  const record=132+index*12,name=output.toString("latin1",record,record+4);
  const offset=output.readUInt32BE(record+4),size=output.readUInt32BE(record+8);
  entries.push({name,data:name==="B2A0"?b2a:Buffer.from(output.subarray(offset,offset+size))});
 }
 let cursor=132+count*12;
 for(const entry of entries){entry.offset=cursor;entry.size=entry.data.length;cursor+=(entry.size+3)&~3;}
 const destinationProfile=Buffer.alloc(cursor);output.copy(destinationProfile,0,0,128);
 destinationProfile.writeUInt32BE(cursor,0);destinationProfile.writeUInt32BE(count,128);
 entries.forEach((entry,index)=>{
  const record=132+index*12;destinationProfile.write(entry.name,record,"latin1");
  destinationProfile.writeUInt32BE(entry.offset,record+4);destinationProfile.writeUInt32BE(entry.size,record+8);
  entry.data.copy(destinationProfile,entry.offset);
 });
 const iccPayload=Buffer.concat([
  Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,1]),sourceProfile,
 ]);
 const jpeg=insertJpegSegmentBeforeSos(tinyAdobeYcckJpeg(),0xe2,iccPayload);
 const decoded=decodeJpeg(jpeg);
 const expected=new ColorTransform(
  IccProfile.parse(sourceProfile),IccProfile.parse(destinationProfile),
  {intent:"relative",blackPointCompensation:true},
 ).convertBytes(decoded.data);
 for(const profile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  const doc=new PdfDocument({
   profile,iccCmyk:destinationProfile,
   outputConditionIdentifier:"JPEG CMYK mft2 B2A "+profile+" integration test",
   compress:false,
  });
  doc.image(jpeg,{width:72,height:72});
  const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
  assert.equal(report.images[0].colorSpace,"CMYK",profile);
  assert.equal(report.images[0].converted,true,profile);
  assert.deepEqual([...findPdfImageStream(pdf,"/ColorSpace /DeviceCMYK")],[...expected],
   profile+" must transform DCT-decoded CMYK JPEG samples from their embedded source ICC through the destination mft2 B2A LUT");
  assert.ok(latin.includes("/S /GTS_PDFX"),profile+" must retain the JPEG OutputIntent");
 }
});

test("PDF/X: RGB vector serialization uses a CMYK output profile with an mft2 B2A transform",()=>{
 const output=buildMinimalPdfxOutputProfile(2);
 const grid=5,values=[];
 for(let x=0;x<grid;x++) for(let y=0;y<grid;y++) for(let z=0;z<grid;z++){
  const a=x/(grid-1),b=y/(grid-1),c=z/(grid-1);
  values.push(a,b,c,(a+2*b+3*c)/6);
 }
 const b2a=buildMft2Tag(3,4,grid,values);
 const count=output.readUInt32BE(128),entries=[];
 for(let index=0;index<count;index++){
  const record=132+index*12,name=output.toString("latin1",record,record+4);
  const offset=output.readUInt32BE(record+4),size=output.readUInt32BE(record+8);
  entries.push({name,data:name==="B2A0"?b2a:Buffer.from(output.subarray(offset,offset+size))});
 }
 let cursor=132+count*12;
 for(const entry of entries){entry.offset=cursor;entry.size=entry.data.length;cursor+=(entry.size+3)&~3;}
 const rebuilt=Buffer.alloc(cursor);output.copy(rebuilt,0,0,128);
 rebuilt.writeUInt32BE(cursor,0);rebuilt.writeUInt32BE(count,128);
 entries.forEach((entry,index)=>{
  const record=132+index*12;rebuilt.write(entry.name,record,"latin1");
  rebuilt.writeUInt32BE(entry.offset,record+4);rebuilt.writeUInt32BE(entry.size,record+8);
  entry.data.copy(rebuilt,entry.offset);
 });
 const source=IccProfile.parse(buildSrgbProfile()),destination=IccProfile.parse(rebuilt);
 const expected=new ColorTransform(source,destination,{intent:"relative",blackPointCompensation:true})
  .convertColor([1,0,0]);
 const doc=new PdfDocument({profile:"pdfx-4",iccCmyk:rebuilt,outputConditionIdentifier:"mft2 B2A integration test",compress:false});
 doc.rect(10,10,30,20,{fill:"#ff0000"});
 const pdf=doc.toBuffer().toString("latin1");
 const match=pdf.match(/([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+) k/);
 assert.ok(match,"PDF/X vector fill must be serialized as a four-channel CMYK operator");
 match.slice(1).map(Number).forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<=0.001,
  "PDF/X CMYK channel "+index+" must match the output profile's mft2 B2A transform"));
 assert.ok(pdf.includes("/S /GTS_PDFX"),"the output ICC profile must be embedded as a PDF/X OutputIntent");
});


test("CMYK ICC: conserva el JPEG DCT cuando el perfil de origen ya es el OutputIntent",()=>{
 const profile=buildMinimalPdfxOutputProfile(2);
 const jpeg=insertJpegSegmentBeforeSos(
  tinyAdobeYcckJpeg(),0xe2,
  Buffer.concat([Buffer.from("ICC_PROFILE\0","latin1"),Buffer.from([1,1]),profile]),
 );
 const info=jpegInfo(jpeg);
 assert.deepEqual(info.icc,profile,"the JPEG APP2 profile must match the PDF/X OutputIntent byte for byte");
 for(const outputProfile of ["pdfx-1a","pdfx-3","pdfx-4"]){
  const doc=new PdfDocument({
   profile:outputProfile,iccCmyk:profile,
   outputConditionIdentifier:"Identical CMYK source and destination profile "+outputProfile,
   compress:false,
  });
  doc.image(jpeg,{width:72,height:72});
  const report=doc.report(),pdf=doc.toBuffer(),latin=pdf.toString("latin1");
  assert.equal(report.images[0].colorSpace,"CMYK",outputProfile);
  assert.equal(report.images[0].converted,false,
   outputProfile+" must bypass raster conversion for identical source and destination ICC profiles");
  assert.ok(pdf.includes(jpeg),outputProfile+" must embed the original CMYK JPEG DCT stream unchanged");
  assert.ok(latin.includes("/Filter /DCTDecode"),outputProfile+" must keep the image DCT-compressed");
  assert.ok(latin.includes("/ColorSpace /DeviceCMYK"),outputProfile+" must interpret retained samples under its CMYK OutputIntent");
  assert.ok(latin.includes("/S /GTS_PDFX"),outputProfile+" must embed the matching CMYK OutputIntent");
 }
});


test("BMP V5: rechaza el campo reservado bV5Reserved distinto de cero",()=>{
 const bmp=tinyBmpV5(buildSrgbProfile());
 bmp.writeUInt32LE(1,14+120);
 assert.throws(()=>decodeBmp(bmp),/bV5Reserved debe ser cero/);
});

test("GIF: rechaza bits reservados del descriptor de imagen",()=>{
 const malformed=tinyGif();
 malformed[28] |= 0x08;
 assert.throws(()=>decodeGif(malformed),/bits reservados del descriptor de imagen/);
});


test("BMP: rechaza los campos reservados no nulos del BITMAPFILEHEADER",()=>{
 for(const offset of [6,8]){
  const bmp=tinyBmpV5(buildSrgbProfile());
  bmp.writeUInt16LE(1,offset);
  assert.throws(()=>decodeBmp(bmp),/campos reservados del encabezado de archivo deben ser cero/);
 }
});


test("BMP indexado: valida biClrImportant en 1, 4 y 8 bits",()=>{
 for(const bpp of [1,4,8]){
  const paletteEntries=1<<bpp,pixelOffset=54+paletteEntries*4,fileSize=pixelOffset+4;
  const bmp=Buffer.alloc(fileSize);
  bmp.write("BM",0,"ascii");bmp.writeUInt32LE(fileSize,2);bmp.writeUInt32LE(pixelOffset,10);bmp.writeUInt32LE(40,14);
  bmp.writeInt32LE(1,18);bmp.writeInt32LE(1,22);bmp.writeUInt16LE(1,26);bmp.writeUInt16LE(bpp,28);
  bmp.writeUInt32LE(0,30);bmp.writeUInt32LE(4,34);bmp.writeUInt32LE(paletteEntries,46);
  bmp.writeUInt32LE(paletteEntries+1,50);
  assert.throws(()=>decodeBmp(bmp),/biClrImportant supera el número de entradas de la paleta/,
   "bpp "+bpp+" must reject an important-color count above the palette size");
  bmp.writeUInt32LE(paletteEntries,50);
  assert.deepEqual([...decodeBmp(bmp).data],[0,0,0],
   "bpp "+bpp+" must accept biClrImportant equal to the palette size");
  bmp.writeUInt32LE(0,50);
  assert.doesNotThrow(()=>decodeBmp(bmp),
   "bpp "+bpp+" must accept zero biClrImportant");
 }
});

test("PDF colorant names: escapes delimiters and UTF-8 bytes in Separation and DeviceN names", () => {
 const spotName="Tinta #/ñ (A)";
 const encodedSpot="/Tinta#20#23#2F#C3#B1#20#28A#29";
 const doc=new PdfDocument({compress:false});
 doc.rect(10,10,20,20,{fill:spotColor(spotName,{c:0,m:100,y:0,k:0})});
 doc.rect(35,10,20,20,{fill:deviceNColor(
  ["Canal #/ñ (1)","Canal #/ñ (2)"],
  [{c:100,m:0,y:0,k:0},{c:0,m:100,y:0,k:0}],
  [0.5,0.75],
 )});
 const pdf=doc.toBuffer().toString("latin1");
 assert.ok(pdf.includes("/Separation "+encodedSpot+" /DeviceCMYK"),
  "Separation names must encode PDF delimiters and UTF-8 bytes as #XX escapes");
 for(const [index,expected] of [
  [1,"/Canal#20#23#2F#C3#B1#20#28"+"1#29"],
  [2,"/Canal#20#23#2F#C3#B1#20#28"+"2#29"],
 ]){
  assert.ok(pdf.includes(expected),
   "DeviceN colorant "+index+" must use the same byte-safe PDF name encoding");
 }
 assert.ok(!pdf.includes("Tinta #/ñ")&&!pdf.includes("Canal #/ñ"),
  "raw user colorant names must never be injected into PDF name syntax");
});

test("DOCX: advierte cuando omite contenido altChunk en lugar de perderlo silenciosamente", () => {
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:altChunk r:id="htmlChunk1"/></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 assert.ok(model.warnings.some(w=>w.includes("w:altChunk")&&w.includes("htmlChunk1")));
});

test("DOCX: informa de notas, comentarios y objetos OLE que aún no se importan", () => {
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:footnoteReference w:id="2"/><w:endnoteReference w:id="3"/><w:commentReference w:id="4"/><w:object/></w:r></w:p></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 assert.ok(model.warnings.some(w=>w.includes("nota al pie o nota final")));
 assert.ok(model.warnings.some(w=>w.includes("comentario DOCX")));
 assert.ok(model.warnings.some(w=>w.includes("objeto OLE")));
});

test("DOCX: conserva el texto de hipervínculos externos e informa que no son clicables", () => {
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:hyperlink r:id="externalLink"><w:r><w:t>OpenAI</w:t></w:r></w:hyperlink></w:p></w:body></w:document>';
 const rels='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="externalLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/" TargetMode="External"/></Relationships>';
 const model=readDocx(zipPackage([["word/document.xml",xml],["word/_rels/document.xml.rels",rels]]));
 assert.ok(model.blocks.some(block=>block.t==="p"&&block.spans.some(span=>span.text==="OpenAI")));
 assert.ok(model.warnings.some(w=>w.includes("hipervínculo externo DOCX")&&w.includes("externalLink")));
});

test("DOCX: conserva párrafos y tablas dentro de wrappers de inserción, movimiento y customXml", () => {
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
  '<w:ins w:id="1" w:author="Editor"><w:p><w:r><w:t>Inserted paragraph</w:t></w:r></w:p></w:ins>'+
  '<w:moveTo w:id="2" w:author="Editor"><w:p><w:r><w:t>Moved paragraph</w:t></w:r></w:p></w:moveTo>'+
  '<w:customXml><w:p><w:r><w:t>Custom XML paragraph</w:t></w:r></w:p></w:customXml>'+
  '<w:customXml><w:tbl><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc><w:customXml><w:p><w:r><w:t>Custom XML table cell</w:t></w:r></w:p></w:customXml><w:ins w:id="9"><w:p><w:r><w:t>Inserted table cell</w:t></w:r></w:p></w:ins></w:tc></w:tr></w:tbl></w:customXml>'+
  '</w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 const texts=model.blocks.filter(block=>block.t==="p").flatMap(block=>block.spans.map(span=>span.text));
 assert.ok(texts.includes("Inserted paragraph"));
 assert.ok(texts.includes("Moved paragraph"));
 assert.ok(texts.includes("Custom XML paragraph"));
 const wrappedTable=model.blocks.find(block=>block.t==="tbl");
 assert.ok(wrappedTable,"the table nested inside customXml must be retained as a top-level block");
 assert.ok(wrappedTable.tbl.rows[0].cells[0].blocks.some(block=>block.t==="p"&&block.spans.some(span=>span.text==="Custom XML table cell")));
 assert.ok(wrappedTable.tbl.rows[0].cells[0].blocks.some(block=>block.t==="p"&&block.spans.some(span=>span.text==="Inserted table cell")));
});

test("DOCX: evita recursión infinita en controles de contenido sin sdtContent", () => {
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:sdt/><w:tbl><w:tr><w:tc><w:sdt/></w:tc></w:tr></w:tbl></w:body></w:document>';
 const model=readDocx(zipPackage([["word/document.xml",xml]]));
 assert.equal(model.warnings.filter(w=>w.includes("sin w:sdtContent")).length,1,
  "repeated malformed content controls produce one deduplicated warning");
 assert.ok(model.blocks.some(block=>block.t==="tbl"));
});


test("PDF Type0: valida la fuente CID descendiente sin impedir mapas ToUnicode independientes",()=>{
 const content="BT /F0 12 Tf <0001> Tj ET";
 const cmap="1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 beginbfchar <0001> <0041> endbfchar";
 const stream=body=>"<< /Length "+Buffer.byteLength(body,"latin1")+" >>\nstream\n"+body+"\nendstream";
 const makePdf=descendant=>buildSimplePdf([
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
  "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F0 6 0 R >> >> /Contents 4 0 R >>",
  stream(content),
  stream(cmap),
  "<< /Type /Font /Subtype /Type0 /BaseFont /Example /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 5 0 R >>",
  descendant
 ]);
 const valid=new PdfClassicReader(makePdf("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>").toString("latin1"));
 const runs=valid.getPageTextRuns(valid.getPages()[0]);
 assert.equal(runs[0].unicode,"A");
 const invalid=new PdfClassicReader(makePdf("<< /Type /Font /Subtype /Type1 /BaseFont /Example >>").toString("latin1"));
 assert.throws(()=>invalid.getPageTextRuns(invalid.getPages()[0]),/CIDFontType0.*CIDFontType2/);
});
