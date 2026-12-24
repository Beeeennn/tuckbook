import { readFileSync } from "node:fs";
function segment(marker, content) {
  const data = Buffer.from(content);
  const header = Buffer.from([255, marker, 0, 0]);
  header.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([header, data]);
}
// Little-endian TIFF, GPS IFD pointer at offset 26, GPSLatitudeRef = N.
const exif = Buffer.from(
  "45786966000049492a0008000000010025880400010000001a00000000000000010001000200020000004e00000000000000",
  "hex",
);
const source = readFileSync("public/photos/8.jpg");
export const tagged = Buffer.concat([
  source.subarray(0, 2),
  segment(225, exif),
  segment(225, "http://ns.adobe.com/xap/1.0/\0GPSLatitude=private-location"),
  segment(254, "private-comment"),
  source.subarray(2),
  Buffer.from("private-trailer"),
]);
