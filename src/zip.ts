import { inflateRawSync } from "node:zlib";
type ZipEntry = { method:number; crc:number; csize:number; usize:number; offset:number; flags:number; name:string };
const EOCD=0x06054b50, CENTRAL=0x02014b50, LOCAL=0x04034b50;
const MAX_ENTRY_SIZE=512*1024*1024;
function crc32(data:Buffer):number {
 let crc=0xffffffff;
 for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^(crc&1?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}
function need(buf:Buffer,offset:number,length:number):void {
 if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||offset>buf.length-length)
  throw new Error("ZIP dañado: estructura truncada o fuera de límites");
}
/** Lector ZIP defensivo (almacenado y deflate), suficiente para contenedores OOXML/DOCX. */
export class ZipReader {
 private entries=new Map<string,ZipEntry>();
 constructor(private readonly buf:Buffer){
  const min=Math.max(0,buf.length-22-0xffff);let eocd=-1;
  for(let p=buf.length-22;p>=min;p--){if(buf.readUInt32LE(p)===EOCD){eocd=p;break;}}
  if(eocd<0)throw new Error("No es un archivo ZIP/DOCX válido");
  need(buf,eocd,22);
  const disk=buf.readUInt16LE(eocd+4),centralDisk=buf.readUInt16LE(eocd+6);
  const diskCount=buf.readUInt16LE(eocd+8),count=buf.readUInt16LE(eocd+10);
  const centralSize=buf.readUInt32LE(eocd+12),centralOffset=buf.readUInt32LE(eocd+16);
  const commentLength=buf.readUInt16LE(eocd+20);
  need(buf,eocd+22,commentLength);
  if(eocd+22+commentLength!==buf.length||disk!==0||centralDisk!==0||diskCount!==count)
   throw new Error("ZIP dañado: directorio final inconsistente o ZIP multidisco");
  if(count===0xffff||centralSize===0xffffffff||centralOffset===0xffffffff)throw new Error("ZIP64 no está soportado");
  need(buf,centralOffset,centralSize);
  if(centralOffset+centralSize>eocd)throw new Error("ZIP dañado: directorio central fuera de límites");
  let p=centralOffset;
  for(let i=0;i<count;i++){
   need(buf,p,46);if(buf.readUInt32LE(p)!==CENTRAL)throw new Error("ZIP dañado: entrada central inválida");
   const flags=buf.readUInt16LE(p+8),method=buf.readUInt16LE(p+10),crc=buf.readUInt32LE(p+16);
   const csize=buf.readUInt32LE(p+20),usize=buf.readUInt32LE(p+24);
   const nlen=buf.readUInt16LE(p+28),elen=buf.readUInt16LE(p+30),clen=buf.readUInt16LE(p+32);
   const startDisk=buf.readUInt16LE(p+34),offset=buf.readUInt32LE(p+42),recordLength=46+nlen+elen+clen;
   need(buf,p,recordLength);
   if(startDisk!==0||csize===0xffffffff||usize===0xffffffff||offset===0xffffffff)throw new Error("ZIP64 o entrada multidisco no está soportado");
   if(flags&0x41)throw new Error("ZIP cifrado no está soportado");
   if(usize>MAX_ENTRY_SIZE)throw new Error("ZIP rechazado: entrada demasiado grande");
   const name=buf.toString("utf8",p+46,p+46+nlen);
   if(this.entries.has(name))throw new Error(`ZIP dañado: nombre duplicado: ${name}`);
   this.entries.set(name,{method,crc,csize,usize,offset,flags,name});p+=recordLength;
  }
  if(p!==centralOffset+centralSize)throw new Error("ZIP dañado: tamaño del directorio central incorrecto");
 }
 has(name:string):boolean{return this.entries.has(name);}
 names():string[]{return [...this.entries.keys()];}
 read(name:string):Buffer|null{
  const entry=this.entries.get(name);if(!entry)return null;
  const b=this.buf,p=entry.offset;need(b,p,30);
  if(b.readUInt32LE(p)!==LOCAL)throw new Error("ZIP dañado: cabecera local inválida");
  const localFlags=b.readUInt16LE(p+6),localMethod=b.readUInt16LE(p+8);
  const nlen=b.readUInt16LE(p+26),elen=b.readUInt16LE(p+28),start=p+30+nlen+elen;
  need(b,p+30,nlen+elen);need(b,start,entry.csize);
  if(start+entry.csize>b.length||localMethod!==entry.method||(localFlags&0x41)!==0||(localFlags&1)!==(entry.flags&1))
   throw new Error("ZIP dañado: cabecera local incompatible");
  if(b.toString("utf8",p+30,p+30+nlen)!==entry.name)throw new Error("ZIP dañado: nombre local distinto del directorio central");
  const compressed=b.subarray(start,start+entry.csize);let data:Buffer;
  if(entry.method===0){if(entry.csize!==entry.usize)throw new Error("ZIP dañado: tamaño almacenado inconsistente");data=Buffer.from(compressed);}
  else if(entry.method===8){try{data=inflateRawSync(compressed,{maxOutputLength:Math.max(1,entry.usize)});}catch{throw new Error("ZIP dañado: flujo deflate inválido o tamaño descomprimido excesivo");}}
  else throw new Error(`Método de compresión ZIP no soportado: ${entry.method}`);
  if(data.length!==entry.usize)throw new Error("ZIP dañado: tamaño descomprimido incorrecto");
  if(crc32(data)!==entry.crc)throw new Error("ZIP dañado: CRC-32 incorrecto");
  return data;
 }
 text(name:string):string|null{return this.read(name)?.toString("utf8")??null;}
}
