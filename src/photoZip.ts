// ZIP "store" mode for already compressed JPEGs. Keep photo bytes in Blobs,
// and allocate only the small headers and one CRC calculation per worker.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i >>> 0;
});
export async function zipEntry(name: string, blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let crc = 0xffffffff;
  for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return {
    name: new TextEncoder().encode(name),
    blob,
    crc: (crc ^ 0xffffffff) >>> 0,
  };
}

export function photoZip(files: Awaited<ReturnType<typeof zipEntry>>[]) {
  const parts: BlobPart[] = [],
    index: BlobPart[] = [];
  let offset = 0,
    directory = 0;
  for (const { name, blob, crc } of files) {
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x800, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);
    parts.push(local, name, blob);
    index.push(central, name);
    offset += local.byteLength + name.length + blob.size;
    directory += central.byteLength + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directory, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...index, end], { type: "application/zip" });
}
