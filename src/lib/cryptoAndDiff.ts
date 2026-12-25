import JSZip from 'jszip';

/* ===================== Cryptographic Hashing (SHA via Web Crypto + Pure-TS MD5) ===================== */

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let hex = '';
  for (let i = 0; i < u8.length; i++) {
    hex += u8[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** Pure TypeScript RFC 1321 MD5 implementation (zero dependencies) */
export function computeMd5Hex(input: Uint8Array): string {
  const r = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  const cmn = (q: number, a: number, b: number, x: number, s: number, t: number) =>
    (((a + q + x + t) | 0) << s | (((a + q + x + t) | 0) >>> (32 - s))) + b | 0;
  const ff = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn((b & c) | (~b & d), a, b, x, s, t);
  const gg = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn((b & d) | (c & ~d), a, b, x, s, t);
  const hh = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn(b ^ c ^ d, a, b, x, s, t);
  const ii = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn(c ^ (b | ~d), a, b, x, s, t);
  void r;

  const origLen = input.length;
  const padLen = ((56 - ((origLen + 1) % 64)) + 64) % 64;
  const totalLen = origLen + 1 + padLen + 8;
  const padded = new Uint8Array(totalLen);
  padded.set(input);
  padded[origLen] = 0x80;

  const bitLenLo = (origLen << 3) >>> 0;
  const bitLenHi = Math.floor((origLen * 8) / 0x100000000) >>> 0;
  const dv = new DataView(padded.buffer);
  dv.setUint32(totalLen - 8, bitLenLo, true);
  dv.setUint32(totalLen - 4, bitLenHi, true);

  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;

  const x = new Uint32Array(16);
  for (let i = 0; i < totalLen; i += 64) {
    for (let j = 0; j < 16; j++) x[j] = dv.getUint32(i + j * 4, true);
    const oa = a, ob = b, oc = c, od = d;

    a = ff(a, b, c, d, x[0], 7, -680876936); d = ff(d, a, b, c, x[1], 12, -389564586);
    c = ff(c, d, a, b, x[2], 17, 606105819); b = ff(b, c, d, a, x[3], 22, -1044525330);
    a = ff(a, b, c, d, x[4], 7, -176418897); d = ff(d, a, b, c, x[5], 12, 1200080426);
    c = ff(c, d, a, b, x[6], 17, -1473231341); b = ff(b, c, d, a, x[7], 22, -45705983);
    a = ff(a, b, c, d, x[8], 7, 1770035416); d = ff(d, a, b, c, x[9], 12, -1958414417);
    c = ff(c, d, a, b, x[10], 17, -42063); b = ff(b, c, d, a, x[11], 22, -1990404162);
    a = ff(a, b, c, d, x[12], 7, 1804603682); d = ff(d, a, b, c, x[13], 12, -40341101);
    c = ff(c, d, a, b, x[14], 17, -1502002290); b = ff(b, c, d, a, x[15], 22, 1236535329);

    a = gg(a, b, c, d, x[1], 5, -165796510); d = gg(d, a, b, c, x[6], 9, -1069501632);
    c = gg(c, d, a, b, x[11], 14, 643717713); b = gg(b, c, d, a, x[0], 20, -373897302);
    a = gg(a, b, c, d, x[5], 5, -701558691); d = gg(d, a, b, c, x[10], 9, 38016083);
    c = gg(c, d, a, b, x[15], 14, -660478335); b = gg(b, c, d, a, x[4], 20, -405537848);
    a = gg(a, b, c, d, x[9], 5, 568446438); d = gg(d, a, b, c, x[14], 9, -1019803690);
    c = gg(c, d, a, b, x[3], 14, -187363961); b = gg(b, c, d, a, x[8], 20, 1163531501);
    a = gg(a, b, c, d, x[13], 5, -1444681467); d = gg(d, a, b, c, x[2], 9, -51403784);
    c = gg(c, d, a, b, x[7], 14, 1735328473); b = gg(b, c, d, a, x[12], 20, -1926607734);

    a = hh(a, b, c, d, x[5], 4, -378558); d = hh(d, a, b, c, x[8], 11, -2022574463);
    c = hh(c, d, a, b, x[11], 16, 1839030562); b = hh(b, c, d, a, x[14], 23, -35309556);
    a = hh(a, b, c, d, x[1], 4, -1530992060); d = hh(d, a, b, c, x[4], 11, 1272893353);
    c = hh(c, d, a, b, x[7], 16, -155497632); b = hh(b, c, d, a, x[10], 23, -1094730640);
    a = hh(a, b, c, d, x[13], 4, 681279174); d = hh(d, a, b, c, x[0], 11, -358537222);
    c = hh(c, d, a, b, x[3], 16, -722521979); b = hh(b, c, d, a, x[6], 23, 76029189);
    a = hh(a, b, c, d, x[9], 4, -640364487); d = hh(d, a, b, c, x[12], 11, -421815835);
    c = hh(c, d, a, b, x[15], 16, 530742520); b = hh(b, c, d, a, x[2], 23, -995338651);

    a = ii(a, b, c, d, x[0], 6, -198630844); d = ii(d, a, b, c, x[7], 10, 1126891415);
    c = ii(c, d, a, b, x[14], 15, -1416354905); b = ii(b, c, d, a, x[5], 21, -57434055);
    a = ii(a, b, c, d, x[12], 6, 1700485571); d = ii(d, a, b, c, x[3], 10, -1894986606);
    c = ii(c, d, a, b, x[10], 15, -1051523); b = ii(b, c, d, a, x[1], 21, -2054922799);
    a = ii(a, b, c, d, x[8], 6, 1873313359); d = ii(d, a, b, c, x[15], 10, -30611744);
    c = ii(c, d, a, b, x[6], 15, -1560198380); b = ii(b, c, d, a, x[13], 21, 1309151649);
    a = ii(a, b, c, d, x[4], 6, -145523070); d = ii(d, a, b, c, x[11], 10, -1120210379);
    c = ii(c, d, a, b, x[2], 15, 718787259); b = ii(b, c, d, a, x[9], 21, -343485551);

    a = (a + oa) | 0;
    b = (b + ob) | 0;
    c = (c + oc) | 0;
    d = (d + od) | 0;
  }

  const out = new Uint8Array(16);
  const odv = new DataView(out.buffer);
  odv.setInt32(0, a, true);
  odv.setInt32(4, b, true);
  odv.setInt32(8, c, true);
  odv.setInt32(12, d, true);
  return toHex(out);
}

export interface FileHashes {
  sha256: string;
  sha1: string;
  sha512: string;
  md5: string;
}

export async function computeFileHashes(bytes: Uint8Array): Promise<FileHashes> {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const [sha256, sha1, sha512] = await Promise.all([
    crypto.subtle.digest('SHA-256', buf),
    crypto.subtle.digest('SHA-1', buf),
    crypto.subtle.digest('SHA-512', buf),
  ]);
  return {
    sha256: toHex(sha256),
    sha1: toHex(sha1),
    sha512: toHex(sha512),
    md5: computeMd5Hex(bytes),
  };
}

/* ===================== Multi-page TIFF Encoder ===================== */

/** PackBits, the lossless run-length compression every TIFF reader supports. Rows are packed separately. */
function packBits(rgb: Uint8Array, rowBytes: number): Uint8Array {
  const out = new Uint8Array(rgb.length + (Math.ceil(rowBytes / 128) + 1) * Math.ceil(rgb.length / rowBytes));
  let o = 0;
  for (let row = 0; row < rgb.length; row += rowBytes) {
    const end = row + rowBytes;
    let i = row;
    while (i < end) {
      let run = 1;
      while (i + run < end && run < 128 && rgb[i + run] === rgb[i]) run++;
      if (run >= 3) {
        out[o++] = 257 - run;
        out[o++] = rgb[i];
        i += run;
        continue;
      }
      const start = i;
      while (i < end && i - start < 128 && !(i + 2 < end && rgb[i] === rgb[i + 1] && rgb[i] === rgb[i + 2])) i++;
      out[o++] = i - start - 1;
      out.set(rgb.subarray(start, i), o);
      o += i - start;
    }
  }
  return out.slice(0, o);
}

/** Little-endian RGB TIFF with any number of pages. Pages are compressed as they are added to save memory. */
export class TiffWriter {
  private pages: { w: number; h: number; data: Uint8Array }[] = [];

  constructor(private readonly dpi = 150) {}

  addPage(canvas: HTMLCanvasElement): void {
    const w = canvas.width;
    const h = canvas.height;
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      rgb[j] = rgba[i];
      rgb[j + 1] = rgba[i + 1];
      rgb[j + 2] = rgba[i + 2];
    }
    this.pages.push({ w, h, data: packBits(rgb, w * 3) });
  }

  finish(): Uint8Array {
    const tagCount = 12;
    const ifdSize = 2 + tagCount * 12 + 4;
    const extraSize = 6 + 8 + 8; // BitsPerSample + XResolution + YResolution
    // Every page starts on an even offset, as the format requires
    const pageSize = (p: { data: Uint8Array }) => ifdSize + extraSize + p.data.byteLength + (p.data.byteLength % 2);
    const totalSize = this.pages.reduce((s, p) => s + pageSize(p), 8);
    if (totalSize > 2_000_000_000) throw new Error('This document is too large for a single TIFF file. Split it first.');

    const u8 = new Uint8Array(totalSize);
    const dv = new DataView(u8.buffer);
    u8[0] = 0x49;
    u8[1] = 0x49;
    dv.setUint16(2, 42, true);
    dv.setUint32(4, 8, true);

    let offset = 8;
    this.pages.forEach((p, i) => {
      const bpsOffset = offset + ifdSize;
      const xResOffset = bpsOffset + 6;
      const yResOffset = xResOffset + 8;
      const stripOffset = yResOffset + 8;
      const next = offset + pageSize(p);

      dv.setUint16(offset, tagCount, true);
      let t = offset + 2;
      const writeTag = (tag: number, type: number, count: number, value: number) => {
        dv.setUint16(t, tag, true);
        dv.setUint16(t + 2, type, true);
        dv.setUint32(t + 4, count, true);
        dv.setUint32(t + 8, value, true);
        t += 12;
      };
      writeTag(254, 4, 1, this.pages.length > 1 ? 2 : 0); // NewSubfileType: page of a multi-page document
      writeTag(256, 4, 1, p.w); // ImageWidth
      writeTag(257, 4, 1, p.h); // ImageLength
      writeTag(258, 3, 3, bpsOffset); // BitsPerSample
      writeTag(259, 3, 1, 32773); // Compression: PackBits
      writeTag(262, 3, 1, 2); // Photometric: RGB
      writeTag(273, 4, 1, stripOffset); // StripOffsets
      writeTag(277, 3, 1, 3); // SamplesPerPixel
      writeTag(278, 4, 1, p.h); // RowsPerStrip
      writeTag(279, 4, 1, p.data.byteLength); // StripByteCounts
      writeTag(282, 5, 1, xResOffset); // XResolution
      writeTag(283, 5, 1, yResOffset); // YResolution
      dv.setUint32(t, i < this.pages.length - 1 ? next : 0, true);

      for (let k = 0; k < 3; k++) dv.setUint16(bpsOffset + k * 2, 8, true);
      for (const at of [xResOffset, yResOffset]) {
        dv.setUint32(at, this.dpi, true);
        dv.setUint32(at + 4, 1, true);
      }
      u8.set(p.data, stripOffset);
      offset = next;
    });
    return u8;
  }
}

/* ===================== Minimal Valid OpenXML PPTX Builder (via JSZip) ===================== */

export async function buildPptxFromImages(
  slides: { jpegBytes: Uint8Array; widthPx: number; heightPx: number }[],
): Promise<Uint8Array> {
  const zip = new JSZip();
  const emuW = 12192000; // 13.333in widescreen (16:9) or scaled per slide
  const emuH = 6858000; // 7.5in

  const slideOverrides = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  ${slideOverrides}
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
  );

  const presRels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join('');
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${presRels}
</Relationships>`,
  );

  const sldIdLst = slides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join('');
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst}</p:sldIdLst>
  <p:sldSz cx="${emuW}" cy="${emuH}"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`,
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`,
  );
  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`,
  );
  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );

  slides.forEach((sl, i) => {
    const idx = i + 1;
    const aspect = sl.widthPx / Math.max(1, sl.heightPx);
    const slideAspect = emuW / emuH;
    const cx = aspect > slideAspect ? emuW : Math.round(emuH * aspect);
    const cy = aspect > slideAspect ? Math.round(emuW / aspect) : emuH;
    const offX = Math.round((emuW - cx) / 2);
    const offY = Math.round((emuH - cy) / 2);

    zip.file(`ppt/media/image${idx}.jpg`, sl.jpegBytes);
    zip.file(
      `ppt/slides/_rels/slide${idx}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${idx}.jpg"/>
</Relationships>`,
    );
    zip.file(
      `ppt/slides/slide${idx}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr/>
    <p:pic>
      <p:nvPicPr><p:cNvPr id="2" name="Page ${idx}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
      <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
      <p:spPr>
        <a:xfrm><a:off x="${offX}" y="${offY}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      </p:spPr>
    </p:pic>
  </p:spTree></p:cSld>
</p:sld>`,
    );
  });

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return new Uint8Array(await blob.arrayBuffer());
}

/* ===================== Minimal Valid EPUB 3 Builder (via JSZip) ===================== */

export async function buildEpubFromPages(
  title: string,
  chapters: { heading: string; text: string }[],
): Promise<Uint8Array> {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  );

  const manifestItems = chapters
    .map((_, i) => `<item id="ch${i + 1}" href="ch${i + 1}.xhtml" media-type="application/xhtml+xml"/>`)
    .join('\n    ');
  const spineItems = chapters.map((_, i) => `<itemref idref="ch${i + 1}"/>`).join('\n    ');
  const navItems = chapters
    .map((c, i) => `<li><a href="ch${i + 1}.xhtml">${esc(c.heading)}</a></li>`)
    .join('\n      ');

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:${crypto.randomUUID?.() || Date.now()}</dc:identifier>
    <dc:title>${esc(title)}</dc:title>
    <dc:language>en</dc:language>
    <dc:creator>OpenFolio</dc:creator>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    ${manifestItems}
  </manifest>
  <spine>
    ${spineItems}
  </spine>
</package>`,
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>${esc(title)}</title></head>
<body><nav epub:type="toc"><h1>${esc(title)}</h1><ol>${navItems}</ol></nav></body>
</html>`,
  );

  chapters.forEach((ch, i) => {
    const paras = ch.text
      .split(/\n{2,}|\r\n\r\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p>${esc(p).replace(/\n/g, '<br/>')}</p>`)
      .join('\n');
    zip.file(
      `OEBPS/ch${i + 1}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>${esc(ch.heading)}</title></head>
<body style="font-family:serif;line-height:1.6;"><h1>${esc(ch.heading)}</h1>\n${paras || '<p></p>'}</body>
</html>`,
    );
  });

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return new Uint8Array(await blob.arrayBuffer());
}

/* ===================== Clean LCS Line Diff ===================== */

export interface DiffLine {
  type: 'same' | 'add' | 'remove';
  text: string;
}

/** Classic longest-common-subsequence diff for blocks small enough to compare in full */
function lcsDiff(a: string[], b: string[], out: DiffLine[]): void {
  const m = a.length;
  const w = b.length + 1;
  const dp = new Uint32Array((m + 1) * w);
  for (let i = m - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < m && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i++] });
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) out.push({ type: 'remove', text: a[i++] });
    else out.push({ type: 'add', text: b[j++] });
  }
  while (i < m) out.push({ type: 'remove', text: a[i++] });
  while (j < b.length) out.push({ type: 'add', text: b[j++] });
}

/** Lines that occur exactly once on both sides, in matching order: safe points to split a large diff */
function findAnchors(a: string[], b: string[]): [number, number][] {
  const count = new Map<string, { inA: number; inB: number; i: number; j: number }>();
  a.forEach((t, i) => {
    const e = count.get(t) ?? { inA: 0, inB: 0, i, j: -1 };
    e.inA++;
    count.set(t, e);
  });
  b.forEach((t, j) => {
    const e = count.get(t);
    if (e) {
      e.inB++;
      e.j = j;
    }
  });
  const pairs = Array.from(count.values()).filter((e) => e.inA === 1 && e.inB === 1);
  // Longest increasing subsequence of j (pairs are already sorted by i)
  const tails: number[] = [];
  const prev = new Array<number>(pairs.length).fill(-1);
  pairs.forEach((p, k) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]].j < p.j) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[k] = tails[lo - 1];
    tails[lo] = k;
  });
  const anchors: [number, number][] = [];
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prev[k]) anchors.push([pairs[k].i, pairs[k].j]);
  return anchors.reverse();
}

function diffBlock(a: string[], b: string[], out: DiffLine[]): void {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) out.push({ type: 'same', text: a[head++] });
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const midA = a.slice(head, a.length - tail);
  const midB = b.slice(head, b.length - tail);

  if ((midA.length + 1) * (midB.length + 1) <= 4_000_000) {
    lcsDiff(midA, midB, out);
  } else {
    const anchors = findAnchors(midA, midB);
    if (anchors.length === 0) {
      midA.forEach((text) => out.push({ type: 'remove', text }));
      midB.forEach((text) => out.push({ type: 'add', text }));
    } else {
      let [i, j] = [0, 0];
      for (const [ai, bj] of anchors) {
        diffBlock(midA.slice(i, ai), midB.slice(j, bj), out);
        out.push({ type: 'same', text: midA[ai] });
        [i, j] = [ai + 1, bj + 1];
      }
      diffBlock(midA.slice(i), midB.slice(j), out);
    }
  }
  for (let k = a.length - tail; k < a.length; k++) out.push({ type: 'same', text: a[k] });
}

export function diffLines(oldText: string, newText: string): DiffLine[] {
  const out: DiffLine[] = [];
  diffBlock(oldText.split('\n'), newText.split('\n'), out);
  return out;
}
