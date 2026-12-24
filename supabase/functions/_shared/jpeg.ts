// Only keep JPEG coding segments and image data. Drop all APPn segments
// (EXIF/GPS, XMP, IPTC, ICC, embedded thumbnails), comments and trailing data.
// The app draws oriented pixels before encoding. The edge repeats the filter
// because a presigned upload does not establish what bytes the client sent.
export function cleanJpeg(input: Uint8Array, maxEdge: number) {
  const invalid = () => new Error("Invalid JPEG");
  if (input[0] !== 255 || input[1] !== 216) throw invalid();
  const bytes = new Uint8Array(input.length);
  bytes.set(input.subarray(0, 2));
  let pos = 2,
    written = 2,
    width = 0,
    height = 0,
    scanned = false;
  const word = (at: number) => (input[at] << 8) | input[at + 1];
  while (pos < input.length) {
    const start = pos;
    if (input[pos++] !== 255) throw invalid();
    while (input[pos] === 255) pos++;
    const marker = input[pos++];
    if (marker === 217) {
      if (!scanned) throw invalid();
      bytes.set([255, 217], written);
      return { bytes: bytes.subarray(0, written + 2), width, height };
    }
    const length = word(pos);
    const end = pos + length;
    if (length < 2 || end > input.length) throw invalid();
    if ((marker >= 224 && marker <= 239) || marker === 254) {
      pos = end;
      continue;
    }
    if (marker === 192 || marker === 194) {
      if (width || length < 11 || length !== 8 + 3 * input[pos + 7])
        throw invalid();
      height = word(pos + 3);
      width = word(pos + 5);
      if (!width || !height || Math.max(width, height) > maxEdge)
        throw invalid();
    } else if (![196, 219, 221, 218].includes(marker)) throw invalid();
    pos = end;
    if (marker === 218) {
      if (!width || length < 8) throw invalid();
      // Stuffed FF bytes and restart markers belong to the scan.
      while (pos < input.length) {
        if (input[pos] !== 255) {
          pos++;
          continue;
        }
        const next = input[pos + 1];
        if (next === 0 || (next >= 208 && next <= 215)) pos += 2;
        else break;
      }
      if (pos === end) throw invalid();
      scanned = true;
    }
    bytes.set(input.subarray(start, pos), written);
    written += pos - start;
  }
  throw invalid();
}
