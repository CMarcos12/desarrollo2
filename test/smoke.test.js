import { parseCsv } from "../dist/csv.js";
import { num, pdfText } from "../dist/pdf.js";
import { deflateRawSync, inflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import { PdfDocument, buildSrgbProfile, FontCatalog, IccProfile, ColorTransform, convertDocx, appendDocx, readDocx, renderDocx, spotColor, deviceNColor } from "../dist/index.js";
import { Clut } from "../dist/icc-profile.js";
function setIccD50Header(profile) {
 [0.9642,1,0.8249].forEach((value,index)=>profile.writeInt32BE(Math.round(value*65536),68+index*4));
}
import { ZipReader } from "../dist/zip.js";
import { decodePng, pngInfo } from "../dist/png.js";
import { decodeGif, isGif } from "../dist/gif.js";
import { decodeBmp, isBmp } from "../dist/bmp.js";
import { jpegInfo, decodeJpeg } from "../dist/jpeg.js";
import { prepareLayout } from "../dist/textlayout.js";
import { TtfFont } from "../dist/ttf.js";
import { parseXml, textOf } from "../dist/xml.js";
const require = createRequire(import.meta.url);

function findPdfImageStream(pdf, colorSpaceToken) {
 const latin=pdf.toString("latin1"), marker="/Subtype /Image";
 let imageAt=latin.indexOf(marker);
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
     return dictionary.includes("/Filter /FlateDecode") ? inflateSync(stream) : stream;
    }
   }
  }
  imageAt=latin.indexOf(marker,imageAt+marker.length);
 }
 throw new Error(`No PDF image XObject found for color space ${colorSpaceToken}`);
}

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
function zip(name,text,bad=false,comment=Buffer.alloc(0)){const n=Buffer.from(name),d=Buffer.from(text),crc=(crc32(d)+(bad?1:0))>>>0,l=Buffer.alloc(30+n.length+d.length);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(d.length,18);l.writeUInt32LE(d.length,22);l.writeUInt16LE(n.length,26);n.copy(l,30);d.copy(l,30+n.length);const c=Buffer.alloc(46+n.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);n.copy(c,46);const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(l.length,16);e.writeUInt16LE(comment.length,20);return Buffer.concat([l,c,e,comment]);}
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
function tinyBmpV5(icc,{colorSpace=0x4d424544,profileData=128,profileSize=icc.length,declaredSize}={}) {
 const pixelOffset=138,profileStart=14+profileData;
 const length=Math.max(14+128+icc.length,profileStart+profileSize);
 const b=Buffer.alloc(length);b.write("BM",0,"ascii");b.writeUInt32LE(declaredSize??length,2);b.writeUInt32LE(pixelOffset,10);b.writeUInt32LE(124,14);
 b.writeInt32LE(1,18);b.writeInt32LE(1,22);b.writeUInt16LE(1,26);b.writeUInt16LE(24,28);b.writeUInt32LE(0,30);b.writeUInt32LE(4,34);
 b.writeUInt32LE(colorSpace,70);b.writeUInt32LE(profileData,126);b.writeUInt32LE(profileSize,130);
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
 assert.throws(
  ()=>new PdfDocument({profile:"cmyk",iccCmyk:destinationProfile,requireIccColorManagement:true}).image(
   tinyBmpV5(profile,{colorSpace:0}),{width:72,height:72}),
  /espacio de color no soportado/,
  "strict CMYK conversion must reject an unimplemented calibrated source space before emitting pixels",
 );
});
test("BMP V5: rechaza perfiles enlazados y offsets/tamaños ICC malformados",()=>{
 const profile=buildSrgbProfile();
 assert.throws(()=>decodeBmp(tinyBmpV5(profile,{colorSpace:0x4c494e4b})),/perfil ICC enlazado no soportado/);
 assert.throws(()=>decodeBmp(tinyBmpV5(profile,{profileData:124})),/perfil ICC incrustado fuera de límites/);
 assert.throws(()=>decodeBmp(tinyBmpV5(profile,{profileSize:profile.length+1,declaredSize:142+profile.length})),/perfil ICC incrustado fuera de límites/);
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
 assert.notDeepEqual(IccProfile.parse(p3Profile).toXyz([1,0,0],"relative"),IccProfile.parse(source).toXyz([1,0,0],"relative"),
  "cICP Display P3 must take precedence over a lower-priority sRGB chunk");
 const p3Expected=new ColorTransform(IccProfile.parse(p3Profile),IccProfile.parse(destination))
  .convertColor([1,0,0]).map(value=>Math.round(value*255));
 const p3Doc=new PdfDocument({profile:"cmyk",iccCmyk:destination,requireIccColorManagement:true,compress:false});
 p3Doc.image(p3,{width:72,height:72});
 assert.deepEqual([...findPdfImageStream(p3Doc.toBuffer(),"/ColorSpace /CSICC")],p3Expected);
 const bt2020=make(pngChunk("cICP",Buffer.from([9,13,0,1])));
 assert.equal(IccProfile.parse(pngInfo(bt2020).icc).space,"RGB ");
 for(const unsupported of [Buffer.from([9,16,0,1]),Buffer.from([1,1,0,0]),Buffer.from([1,13,1,1])]) {
  assert.throws(()=>decodePng(make(pngChunk("cICP",unsupported))),/cICP no compatible/);
 }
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
