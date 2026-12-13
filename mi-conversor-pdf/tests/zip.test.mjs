import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { ZipReader } from "../dist/zip.js";

function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeZip(name, value, method = 0) {
  const filename = Buffer.from(name, "utf8");
  const raw = Buffer.from(value, "utf8");
  const compressed = method === 8 ? deflateRawSync(raw) : raw;
  const local = Buffer.alloc(30 + filename.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc32(raw), 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(filename.length, 26);
  filename.copy(local, 30);

  const centralOffset = local.length + compressed.length;
  const central = Buffer.alloc(46 + filename.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc32(raw), 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(filename.length, 28);
  filename.copy(central, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return { buffer: Buffer.concat([local, compressed, central, end]), centralOffset };
}

test("lee entradas ZIP almacenadas y deflate", () => {
  for (const method of [0, 8]) {
    const { buffer } = makeZip("word/document.xml", "<doc>áéí</doc>", method);
    const zip = new ZipReader(buffer);
    assert.equal(zip.has("word/document.xml"), true);
    assert.equal(zip.text("word/document.xml"), "<doc>áéí</doc>");
  }
});

test("rechaza archivos que no son ZIP y directorios centrales truncados", () => {
  assert.throws(() => new ZipReader(Buffer.from("no es zip")), /ZIP|válido/i);
  const { buffer } = makeZip("a.txt", "hola");
  assert.throws(() => new ZipReader(buffer.subarray(0, buffer.length - 8)), /ZIP|directorio|dañado/i);
});

test("rechaza tamaños descomprimidos falsificados", () => {
  const { buffer, centralOffset } = makeZip("a.txt", "contenido", 8);
  buffer.writeUInt32LE(10_000, centralOffset + 24);
  const zip = new ZipReader(buffer);
  assert.throws(() => zip.read("a.txt"), /dañado|tamaño/i);
});

test("rechaza entradas que declaran un tamaño excesivo", () => {
  const { buffer, centralOffset } = makeZip("a.txt", "x");
  buffer.writeUInt32LE(128 * 1024 * 1024 + 1, centralOffset + 24);
  assert.throws(() => new ZipReader(buffer), /demasiado grande/i);
});

test("rechaza entradas ZIP duplicadas y cabeceras locales inconsistentes", () => {
  const first = makeZip("same.txt", "uno");
  const second = makeZip("same.txt", "dos");
  const combined = Buffer.concat([
    first.buffer.subarray(0, first.centralOffset),
    second.buffer.subarray(0, second.centralOffset),
  ]);
  const centralOffset = combined.length;
  const centralA = first.buffer.subarray(first.centralOffset, first.buffer.length - 22);
  const centralB = second.buffer.subarray(second.centralOffset, second.buffer.length - 22);
  const central = Buffer.concat([centralA, centralB]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  assert.throws(() => new ZipReader(Buffer.concat([combined, central, end])), /duplicada/i);

  const { buffer } = makeZip("a.txt", "hola");
  buffer.writeUInt16LE(99, 8);
  const zip = new ZipReader(buffer);
  assert.throws(() => zip.read("a.txt"), /no coincide/i);
});

test("rechaza CRC y tamaños locales inconsistentes con el directorio central", () => {
  for (const [offset, value] of [[14, 0], [18, 999], [22, 999]]) {
    const { buffer } = makeZip("a.txt", "contenido");
    buffer.writeUInt32LE(value, offset);
    const zip = new ZipReader(buffer);
    assert.throws(() => zip.read("a.txt"), /CRC o tamaños de cabecera local no coinciden/i);
  }
});

test("rechaza métodos de compresión desconocidos", () => {
  const { buffer, centralOffset } = makeZip("a.txt", "hola");
  buffer.writeUInt16LE(99, 8);
  buffer.writeUInt16LE(99, centralOffset + 10);
  assert.throws(() => new ZipReader(buffer), /Método de compresión ZIP no soportado/i);
});

test("rechaza entradas cuyo contenido no coincide con el CRC32 del directorio central", () => {
  const { buffer, centralOffset } = makeZip("integridad.txt", "contenido original");
  const zip = new ZipReader(buffer);
  assert.equal(zip.text("integridad.txt"), "contenido original");
  buffer[30 + Buffer.byteLength("integridad.txt")] ^= 0x01;
  const damaged = new ZipReader(buffer);
  assert.throws(() => damaged.read("integridad.txt"), /CRC32 incorrecto/i);
});


test("rechaza entradas cuya cabecera local apunta al directorio central", () => {
  const { buffer, centralOffset } = makeZip("a.txt", "contenido");
  buffer.writeUInt32LE(centralOffset, centralOffset + 42);
  assert.throws(() => new ZipReader(buffer), /apunta dentro del directorio central/i);
});

test("rechaza tamaños del directorio central con bytes sobrantes", () => {
  const { buffer, centralOffset } = makeZip("a.txt", "contenido");
  const eocd = buffer.length - 22;
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const damaged = Buffer.concat([
    buffer.subarray(0, eocd),
    Buffer.from([0]),
    buffer.subarray(eocd),
  ]);
  damaged.writeUInt32LE(centralSize + 1, eocd + 13);
  assert.throws(() => new ZipReader(damaged), /tamaño del directorio central no coincide/i);
});

test("rechaza dos entradas que reutilizan el mismo offset de cabecera local", () => {
  const first = makeZip("first.txt", "uno");
  const second = makeZip("second.txt", "dos");
  const firstLocalEnd = first.centralOffset;
  const secondLocalEnd = second.centralOffset;
  const local = Buffer.concat([
    first.buffer.subarray(0, firstLocalEnd),
    second.buffer.subarray(0, secondLocalEnd),
  ]);
  const firstCentral = first.buffer.subarray(firstLocalEnd, first.buffer.length - 22);
  const secondCentral = Buffer.from(second.buffer.subarray(secondLocalEnd, second.buffer.length - 22));
  secondCentral.writeUInt32LE(0, 42);
  const central = Buffer.concat([firstCentral, secondCentral]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  assert.throws(() => new ZipReader(Buffer.concat([local, central, end])), /misma cabecera local/i);
});


test("rechaza indicadores ZIP de cifrado fuerte, datos parcheados y bits reservados", () => {
  for (const [method, flags] of [
    [0, 0x0040], // cifrado fuerte
    [0, 0x0020], // datos parcheados
    [0, 0x0002], // opciones DEFLATE en una entrada almacenada
    [8, 0x0040], // cifrado fuerte
    [8, 0x0020], // datos parcheados
    [8, 0x0010], // compresión mejorada no implementada
    [8, 0x2000], // cabecera local enmascarada
  ]) {
    const { buffer, centralOffset } = makeZip("a.txt", "contenido", method);
    const flagsOnDisk = 0x0800 | flags;
    buffer.writeUInt16LE(flagsOnDisk, 6);
    buffer.writeUInt16LE(flagsOnDisk, centralOffset + 8);
    assert.throws(
      () => new ZipReader(buffer),
      /indicadores generales no soportados/i,
      `method=${method}, flags=0x${flags.toString(16)}`,
    );
  }
});

test("admite las opciones normales de DEFLATE y el descriptor de datos", () => {
  const { buffer, centralOffset } = makeZip("a.txt", "contenido", 8);
  const flags = 0x0800 | 0x0002;
  buffer.writeUInt16LE(flags, 6);
  buffer.writeUInt16LE(flags, centralOffset + 8);
  // Se prueban las opciones normales de DEFLATE. El descriptor real se
  // valida por separado con fixtures completos, no con un flag sin descriptor.
  assert.doesNotThrow(() => new ZipReader(buffer));
});


function makeZipWithDataDescriptor(value = "contenido") {
  const { buffer, centralOffset } = makeZip("a.txt", value);
  const descriptor = Buffer.alloc(16);
  descriptor.writeUInt32LE(0x08074b50, 0);
  descriptor.writeUInt32LE(buffer.readUInt32LE(centralOffset + 16), 4);
  descriptor.writeUInt32LE(buffer.readUInt32LE(centralOffset + 20), 8);
  descriptor.writeUInt32LE(buffer.readUInt32LE(centralOffset + 24), 12);
  buffer.writeUInt16LE(0x0808, 6);
  buffer.writeUInt16LE(0x0808, centralOffset + 8);
  buffer.writeUInt32LE(0, 14);
  buffer.writeUInt32LE(0, 18);
  buffer.writeUInt32LE(0, 22);
  const central = buffer.subarray(centralOffset, buffer.length - 22);
  const end = Buffer.from(buffer.subarray(buffer.length - 22));
  end.writeUInt32LE(centralOffset + descriptor.length, 16);
  return Buffer.concat([buffer.subarray(0, centralOffset), descriptor, central, end]);
}

test("valida el descriptor ZIP con firma opcional", () => {
  const buffer = makeZipWithDataDescriptor();
  const zip = new ZipReader(buffer);
  assert.equal(zip.text("a.txt"), "contenido");
});

test("rechaza descriptores ZIP truncados o inconsistentes", () => {
  const valid = makeZipWithDataDescriptor();
  const corrupt = Buffer.from(valid);
  // El descriptor comienza después de la cabecera local, el nombre y los datos.
  const localNameLength = corrupt.readUInt16LE(26);
  const dataEnd = 30 + localNameLength + Buffer.byteLength("contenido");
  corrupt.writeUInt32LE(0, dataEnd + 4);
  const zip = new ZipReader(corrupt);
  assert.throws(() => zip.read("a.txt"), /descriptor de datos no coincide/i);
});


test("admite descriptor ZIP válido sin firma opcional", () => {
  const signed = makeZipWithDataDescriptor();
  const localEnd = 30 + signed.readUInt16LE(26) + Buffer.byteLength("contenido");
  const centralOffset = signed.readUInt32LE(signed.length - 6);
  const centralSize = signed.readUInt32LE(signed.length - 10);
  const descriptorWithoutSignature = signed.subarray(localEnd + 4, localEnd + 16);
  const central = signed.subarray(centralOffset, centralOffset + centralSize);
  const end = Buffer.from(signed.subarray(signed.length - 22));
  end.writeUInt32LE(centralOffset - 4, 16);
  const buffer = Buffer.concat([
    signed.subarray(0, localEnd),
    descriptorWithoutSignature,
    central,
    end,
  ]);
  assert.equal(new ZipReader(buffer).text("a.txt"), "contenido");
});


test("rechaza registros locales cuyo contenido invade la siguiente entrada", () => {
  const first = makeZip("one.txt", "1");
  const second = makeZip("two.txt", "2");
  const firstLocal = first.buffer.subarray(0, first.centralOffset);
  const secondLocal = second.buffer.subarray(0, second.centralOffset);
  const firstCentral = Buffer.from(first.buffer.subarray(first.centralOffset, first.buffer.length - 22));
  const secondCentral = Buffer.from(second.buffer.subarray(second.centralOffset, second.buffer.length - 22));
  // El primer registro declara datos que se extienden sobre la segunda cabecera local.
  firstCentral.writeUInt32LE(firstLocal.length + 1, 20);
  secondCentral.writeUInt32LE(firstLocal.length, 42);
  const localData = Buffer.concat([firstLocal, secondLocal]);
  const central = Buffer.concat([firstCentral, secondCentral]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(localData.length, 16);
  assert.throws(
    () => new ZipReader(Buffer.concat([localData, central, end])),
    /registros locales se solapan/i,
  );
});


test("no confunde un CRC igual a la firma opcional con un descriptor firmado", () => {
  // Estos cuatro bytes producen CRC32 0x08074b50, igual a la firma opcional ZIP.
  const payload = Buffer.from([0xac, 0x0a, 0x7a, 0xd5]);
  const signed = makeZipWithDataDescriptor(payload);
  const localEnd = 30 + signed.readUInt16LE(26) + payload.length;
  const centralOffset = signed.readUInt32LE(signed.length - 6);
  const centralSize = signed.readUInt32LE(signed.length - 10);
  const descriptorWithoutSignature = signed.subarray(localEnd + 4, localEnd + 16);
  assert.equal(descriptorWithoutSignature.readUInt32LE(0), 0x08074b50);
  const central = signed.subarray(centralOffset, centralOffset + centralSize);
  const end = Buffer.from(signed.subarray(signed.length - 22));
  end.writeUInt32LE(centralOffset - 4, 16);
  const buffer = Buffer.concat([signed.subarray(0, localEnd), descriptorWithoutSignature, central, end]);
  assert.deepEqual(new ZipReader(buffer).read("a.txt"), payload);
});
