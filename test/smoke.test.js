import { deflateRawSync } from "node:zlib";
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import { PdfDocument, buildSrgbProfile, FontCatalog, convertDocx, appendDocx, readDocx, renderDocx } from "../dist/index.js";
import { ZipReader } from "../dist/zip.js";
import { parseXml, textOf } from "../dist/xml.js";
const require = createRequire(import.meta.url);
function crc32(data){let c=0xffffffff;for(const b of data){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^(c&1?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function zipDeflated(name,text,withDescriptor=false,descriptorSignature=true,dataOverride=null){
 const n=Buffer.from(name),d=dataOverride??Buffer.from(text),compressed=deflateRawSync(d),crc=crc32(d),flags=withDescriptor?8:0;
 const l=Buffer.alloc(30+n.length);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(flags,6);l.writeUInt16LE(8,8);
 if(!withDescriptor){l.writeUInt32LE(crc,14);l.writeUInt32LE(compressed.length,18);l.writeUInt32LE(d.length,22);}
 l.writeUInt16LE(n.length,26);n.copy(l,30);
 const descriptor=withDescriptor?(()=>{const offset=descriptorSignature?4:0,b=Buffer.alloc(offset+12);if(descriptorSignature)b.writeUInt32LE(0x08074b50);b.writeUInt32LE(crc,offset);b.writeUInt32LE(compressed.length,offset+4);b.writeUInt32LE(d.length,offset+8);return b;})():Buffer.alloc(0);
 const local=Buffer.concat([l,compressed,descriptor]),c=Buffer.alloc(46+n.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(8,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(compressed.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);n.copy(c,46);
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(local.length,16);
 return Buffer.concat([local,c,e]);
}
function zip(name,text,bad=false,comment=Buffer.alloc(0)){const n=Buffer.from(name),d=Buffer.from(text),crc=(crc32(d)+(bad?1:0))>>>0,l=Buffer.alloc(30+n.length+d.length);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(d.length,18);l.writeUInt32LE(d.length,22);l.writeUInt16LE(n.length,26);n.copy(l,30);d.copy(l,30+n.length);const c=Buffer.alloc(46+n.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);n.copy(c,46);const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(l.length,16);e.writeUInt16LE(comment.length,20);return Buffer.concat([l,c,e,comment]);}
test("public JavaScript API exports the documented entry points",()=>{for(const value of[PdfDocument,buildSrgbProfile,FontCatalog,convertDocx,appendDocx,readDocx,renderDocx])assert.equal(typeof value,"function");});
test("generates a structurally complete minimal PDF without requiring a font",()=>{const doc=new PdfDocument({title:"MiConversorPDF smoke test",date:new Date("2026-01-02T03:04:05Z")});const report=doc.report();assert.equal(report.pages,1);assert.equal(report.profile,"pdf");const bytes=doc.toBuffer();const pdf=bytes.toString("latin1");assert.ok(pdf.startsWith("%PDF-1.7"));assert.match(pdf,/xref\n/);assert.match(pdf,/trailer\n/);assert.ok(pdf.trimEnd().endsWith("%%EOF"));assert.ok(bytes.length>200);assert.throws(()=>doc.toBuffer(),/ya fue generado/);});
test("rejects unknown output profiles instead of silently falling back",()=>{assert.throws(()=>new PdfDocument({profile:"not-a-profile"}),/Perfil desconocido/);});
test("requires an ICC destination profile for PDF/X unless an output condition is declared",()=>{assert.throws(()=>new PdfDocument({profile:"pdfx-4"}),/PDF\/X necesita un perfil ICC/);});
test("builds an sRGB ICC profile with a valid ICC signature",()=>{const profile=buildSrgbProfile();assert.ok(Buffer.isBuffer(profile));assert.ok(profile.length>=132);assert.equal(profile.toString("latin1",36,40),"acsp");});
test("ZIP: lee una entrada válida y valida tamaños y CRC-32",()=>{const z=new ZipReader(zip("word/document.xml","<w:document/>"));assert.equal(z.text("word/document.xml"),"<w:document/>");assert.equal(z.read("missing"),null);});
test("ZIP: acepta comentarios con firmas EOCD falsas embebidas",()=>{const comment=Buffer.alloc(22);comment.writeUInt32LE(0x06054b50,0);const z=new ZipReader(zip("a.txt","ok",false,comment));assert.equal(z.text("a.txt"),"ok");});
test("ZIP: rechaza CRC o tamaños locales distintos del directorio central",()=>{const b=zip("a.txt","x");const bad=Buffer.from(b);bad.writeUInt32LE(0,14);const z=new ZipReader(bad);assert.throws(()=>z.read("a.txt"),/CRC de cabecera local/);});
test("ZIP: rechaza CRC incorrecto",()=>{const z=new ZipReader(zip("a.txt","payload",true));assert.throws(()=>z.read("a.txt"),/CRC-32/);});
test("ZIP: rechaza EOCD truncado y offsets fuera de rango",()=>{const b=zip("a.txt","x");assert.throws(()=>new ZipReader(b.subarray(0,b.length-3)),/ZIP/);const x=Buffer.from(b);x.writeUInt32LE(0xffffffff,x.length-22+16);assert.throws(()=>new ZipReader(x),/ZIP/);});
test("ZIP: rechaza contenedores multidisco",()=>{const b=zip("a.txt","x");const c=Buffer.from(b);c.writeUInt16LE(1,c.length-22+4);assert.throws(()=>new ZipReader(c),/multidisco/);});
test("rejects a malformed ZIP/DOCX container",()=>{assert.throws(()=>new ZipReader(Buffer.from("not a zip")),/No es un archivo ZIP\/DOCX válido/);});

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
 assert.throws(()=>parseXml("<root><a><b/></a></root>",{maxDepth:2}),/profundidad máxima/);
 assert.throws(()=>parseXml("<root><a/><b/></root>",{maxNodes:2}),/número máximo de elementos/);
 assert.throws(()=>parseXml("<root/>",{maxInputLength:4}),/longitud máxima/);
 assert.throws(()=>parseXml("<root>\u0001</root>"),/carácter no permitido/);
});
