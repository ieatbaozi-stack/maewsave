import { describe, expect, it } from "vitest";
import {
  decodeCsvBytesToText,
  detectFileMagicBytes,
  MAX_UPLOAD_PAYLOAD_BYTES,
  resolveNormalizedImageMime,
  validateUploadFile,
} from "../file-validation";

const JPEG_HEADER = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const WEBP_HEADER = new TextEncoder().encode("RIFF\x24\x00\x00\x00WEBPVP8 ");
const WAV_HEADER = new TextEncoder().encode("RIFF\x24\x00\x00\x00WAVEfmt ");
const PDF_HEADER = new TextEncoder().encode("%PDF-1.7\n%sample");
const GIF_HEADER = new TextEncoder().encode("GIF89a\x01\x00");
const ZIP_HEADER = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const EXE_HEADER = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00]);

function buildIsoBmffFtyp(
  majorBrand: string,
  compatibleBrands: readonly string[] = [],
  boxSizeOverride?: number,
): Uint8Array {
  const totalSize = 16 + compatibleBrands.length * 4;
  const declaredSize = boxSizeOverride ?? totalSize;
  const out = new Uint8Array(totalSize);
  out[0] = (declaredSize >>> 24) & 0xff;
  out[1] = (declaredSize >>> 16) & 0xff;
  out[2] = (declaredSize >>> 8) & 0xff;
  out[3] = declaredSize & 0xff;
  const enc = new TextEncoder();
  out.set(enc.encode("ftyp"), 4);
  out.set(enc.encode(majorBrand.padEnd(4, " ").slice(0, 4)), 8);
  // minor_version (4 bytes) at 12..15 = 0
  compatibleBrands.forEach((brand, idx) => {
    out.set(enc.encode(brand.padEnd(4, " ").slice(0, 4)), 16 + idx * 4);
  });
  return out;
}

const HEIC_HEADER = buildIsoBmffFtyp("heic", ["mif1", "heic"]);
const HEIF_COMPAT_HEADER = buildIsoBmffFtyp("mif1", ["mif1", "heic"]);

describe("src/domain/file-validation", () => {
  it("detects magic bytes for JPEG, PNG, PDF, GIF, ZIP, EXE, SVG, HTML, and unknown", () => {
    expect(detectFileMagicBytes(JPEG_HEADER)).toBe("jpeg");
    expect(detectFileMagicBytes(PNG_HEADER)).toBe("png");
    expect(detectFileMagicBytes(PDF_HEADER)).toBe("pdf");
    expect(detectFileMagicBytes(GIF_HEADER)).toBe("gif");
    expect(detectFileMagicBytes(ZIP_HEADER)).toBe("zip");
    expect(detectFileMagicBytes(EXE_HEADER)).toBe("exe");

    expect(
      detectFileMagicBytes(
        new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      ),
    ).toBe("svg");
    expect(
      detectFileMagicBytes(
        new TextEncoder().encode('  <?xml version="1.0"?><svg></svg>'),
      ),
    ).toBe("svg");
    expect(
      detectFileMagicBytes(
        new TextEncoder().encode("<!DOCTYPE html><html><body>x</body></html>"),
      ),
    ).toBe("html");
    expect(
      detectFileMagicBytes(new TextEncoder().encode("<script>alert(1)</script>")),
    ).toBe("html");
    expect(detectFileMagicBytes(new Uint8Array(0))).toBe("unknown");
    expect(
      detectFileMagicBytes(new TextEncoder().encode("Date,Merchant,Amount\n")),
    ).toBe("unknown");
  });

  it("enforces MAX_UPLOAD_PAYLOAD_BYTES (< 4.5MB Vercel limit) and rejects empty files", () => {
    expect(MAX_UPLOAD_PAYLOAD_BYTES).toBe(4 * 1024 * 1024);

    const emptyRes = validateUploadFile({
      name: "empty.png",
      mimeType: "image/png",
      bytes: new Uint8Array(0),
      allowedKinds: ["png"],
    });
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.code).toBe("EMPTY_FILE");
    }

    const oversized = new Uint8Array(MAX_UPLOAD_PAYLOAD_BYTES + 1);
    oversized.set(PNG_HEADER, 0);
    const largeRes = validateUploadFile({
      name: "huge.png",
      mimeType: "image/png",
      bytes: oversized,
      allowedKinds: ["png"],
    });
    expect(largeRes.ok).toBe(false);
    if (!largeRes.ok) {
      expect(largeRes.code).toBe("PAYLOAD_TOO_LARGE");
    }
  });

  it("accepts valid JPEG, PNG, and PDF uploads matching MIME and Magic Bytes", () => {
    const jpeg = validateUploadFile({
      name: "slip.jpg",
      mimeType: "image/jpeg",
      bytes: JPEG_HEADER,
      allowedKinds: ["jpeg", "png"],
    });
    expect(jpeg).toEqual({
      ok: true,
      kind: "jpeg",
      normalizedMime: "image/jpeg",
    });

    const png = validateUploadFile({
      name: "capture.png",
      mimeType: "image/png",
      bytes: PNG_HEADER,
      allowedKinds: ["jpeg", "png"],
    });
    expect(png).toEqual({
      ok: true,
      kind: "png",
      normalizedMime: "image/png",
    });

    const pdf = validateUploadFile({
      name: "statement.pdf",
      mimeType: "application/pdf",
      bytes: PDF_HEADER,
      allowedKinds: ["pdf"],
    });
    expect(pdf).toEqual({
      ok: true,
      kind: "pdf",
      normalizedMime: "application/pdf",
    });
  });

  it("rejects SVG/HTML/EXE/spoofed extensions disguised as PNG, PDF, or CSV", () => {
    const svgAsPng = validateUploadFile({
      name: "evil.png",
      mimeType: "image/png",
      bytes: new TextEncoder().encode('<svg onload="alert(1)"></svg>'),
      allowedKinds: ["jpeg", "png"],
    });
    expect(svgAsPng.ok).toBe(false);

    const htmlAsPdf = validateUploadFile({
      name: "fake.pdf",
      mimeType: "application/pdf",
      bytes: new TextEncoder().encode("<!doctype html><html></html>"),
      allowedKinds: ["pdf"],
    });
    expect(htmlAsPdf.ok).toBe(false);

    const pngAsJpeg = validateUploadFile({
      name: "wrong.jpg",
      mimeType: "image/jpeg",
      bytes: PNG_HEADER,
      allowedKinds: ["jpeg"],
    });
    expect(pngAsJpeg.ok).toBe(false);

    const svgMime = validateUploadFile({
      name: "icon.svg",
      mimeType: "image/svg+xml",
      bytes: new TextEncoder().encode("<svg></svg>"),
      allowedKinds: ["jpeg", "png", "csv"],
    });
    expect(svgMime.ok).toBe(false);

    const svgExtAsCsv = validateUploadFile({
      name: "payload.svg",
      mimeType: "text/csv",
      bytes: new TextEncoder().encode("Date,Amount\n2026-11-25,100"),
      allowedKinds: ["csv"],
    });
    expect(svgExtAsCsv.ok).toBe(false);
  });

  it("decodes UTF-8 BOM and Windows-874/TIS-620 CSV bytes and rejects NUL or binary payloads", () => {
    const utf8BomBytes = Uint8Array.from([
      0xef, 0xbb, 0xbf,
      ...new TextEncoder().encode("วันที่,รายการ,จำนวนเงิน\n25/11/2569,กาแฟ,-65.50\n"),
    ]);
    const utf8Res = validateUploadFile({
      name: "statement.csv",
      mimeType: "text/csv; charset=utf-8",
      bytes: utf8BomBytes,
      allowedKinds: ["csv"],
    });
    expect(utf8Res.ok).toBe(true);
    if (utf8Res.ok) {
      expect(utf8Res.kind).toBe("csv");
      expect(utf8Res.decodedCsvText?.startsWith("วันที่")).toBe(true);
    }

    // Windows-874 / TIS-620 bytes for "วันที่,จำนวน\n25/11/2569,100"
    // ว=0xC7, ั=0xD1, น=0xB9, ท=0xB7, ี=0xD5, ่=0xE8
    const tis620Bytes = Uint8Array.from([
      0xc7, 0xd1, 0xb9, 0xb7, 0xd5, 0xe8, 0x2c, 0x41, 0x6d, 0x6f, 0x75, 0x6e,
      0x74, 0x0a, 0x32, 0x35, 0x2f, 0x31, 0x31, 0x2f, 0x32, 0x35, 0x36, 0x39,
      0x2c, 0x31, 0x30, 0x30,
    ]);
    const tisRes = decodeCsvBytesToText(tis620Bytes);
    expect(tisRes.ok).toBe(true);
    if (tisRes.ok) {
      expect(tisRes.encoding).toBe("windows-874");
      expect(tisRes.text).toContain("วันที่,Amount");
    }

    // Reject NUL byte
    const nulRes = decodeCsvBytesToText(
      Uint8Array.from([0x41, 0x2c, 0x42, 0x00, 0x0a]),
    );
    expect(nulRes.ok).toBe(false);

    // Reject binary magic masquerading as CSV
    const pdfAsCsv = validateUploadFile({
      name: "statement.csv",
      mimeType: "text/csv",
      bytes: PDF_HEADER,
      allowedKinds: ["csv"],
    });
    expect(pdfAsCsv.ok).toBe(false);

    // Reject script prefix in CSV
    const scriptCsv = decodeCsvBytesToText(
      new TextEncoder().encode("  <script>alert(1)</script>"),
    );
    expect(scriptCsv.ok).toBe(false);

    // Reject ZIP/EXE disguised as JPG/PDF and invalid Windows-874 bytes
    expect(
      validateUploadFile({
        name: "archive.jpg",
        mimeType: "image/jpeg",
        bytes: ZIP_HEADER,
        allowedKinds: ["jpeg"],
      }).ok,
    ).toBe(false);

    expect(
      validateUploadFile({
        name: "binary.pdf",
        mimeType: "application/pdf",
        bytes: EXE_HEADER,
        allowedKinds: ["pdf"],
      }).ok,
    ).toBe(false);

    // Allow application/vnd.ms-excel with .csv extension
    const excelCsv = validateUploadFile({
      name: "export.csv",
      mimeType: "application/vnd.ms-excel",
      bytes: new TextEncoder().encode("Date,Amount\n2026-11-25,100.00"),
      allowedKinds: ["csv"],
    });
    expect(excelCsv.ok).toBe(true);

    // Allow empty mimeType when extension and magic bytes match
    const emptyMimePng = validateUploadFile({
      name: "slip.png",
      mimeType: "",
      bytes: PNG_HEADER,
      allowedKinds: ["jpeg", "png"],
    });
    expect(emptyMimePng.ok).toBe(true);

    // Reject SVG/script preceded by leading whitespace and HTML comments
    const commentedSvg = new TextEncoder().encode(
      '  <!-- benign comment -->\n<!-- another --><svg onload="alert(1)"></svg>',
    );
    expect(detectFileMagicBytes(commentedSvg)).toBe("svg");
    expect(
      validateUploadFile({
        name: "disguised.csv",
        mimeType: "text/csv",
        bytes: commentedSvg,
        allowedKinds: ["csv"],
      }).ok,
    ).toBe(false);

    const commentedScript = new TextEncoder().encode(
      "<!-- preamble --> <script>alert(1)</script>",
    );
    expect(detectFileMagicBytes(commentedScript)).toBe("html");
    expect(decodeCsvBytesToText(commentedScript).ok).toBe(false);
  });

  it("detects WebP and HEIC/HEIF ISO BMFF magic bytes and rejects invalid/spoofed ftyp headers", () => {
    expect(detectFileMagicBytes(WEBP_HEADER)).toBe("webp");
    expect(detectFileMagicBytes(WAV_HEADER)).toBe("unknown");
    expect(detectFileMagicBytes(new TextEncoder().encode("RIFF\x00\x00\x00\x00WEB"))).toBe(
      "unknown",
    );

    expect(detectFileMagicBytes(HEIC_HEADER)).toBe("heic");
    expect(detectFileMagicBytes(HEIF_COMPAT_HEADER)).toBe("heic");

    for (const brand of [
      "heic",
      "heix",
      "hevc",
      "hevx",
      "mif1",
      "msf1",
      "heis",
      "hevm",
      "hevs",
    ]) {
      expect(detectFileMagicBytes(buildIsoBmffFtyp(brand))).toBe("heic");
      expect(detectFileMagicBytes(buildIsoBmffFtyp("iso2", [brand]))).toBe("heic");
    }

    // Non-HEIC ISO BMFF (e.g., MP4) must remain unknown
    expect(detectFileMagicBytes(buildIsoBmffFtyp("mp42", ["isom", "mp42"]))).toBe(
      "unknown",
    );

    // Invalid ftyp box size (< 12) must be rejected even if major brand says heic
    expect(detectFileMagicBytes(buildIsoBmffFtyp("heic", [], 0))).toBe("unknown");
    expect(detectFileMagicBytes(buildIsoBmffFtyp("heic", [], 8))).toBe("unknown");
    expect(detectFileMagicBytes(buildIsoBmffFtyp("heic", [], 11))).toBe("unknown");

    // Truncated header (< 12 bytes) must be rejected
    expect(detectFileMagicBytes(HEIC_HEADER.subarray(0, 11))).toBe("unknown");

    // Oversized ftyp boxSize is safely clamped to buffer length
    expect(detectFileMagicBytes(buildIsoBmffFtyp("mif1", ["heic"], 0xffffffff))).toBe(
      "heic",
    );
    expect(detectFileMagicBytes(buildIsoBmffFtyp("mp42", ["isom"], 0xffffffff))).toBe(
      "unknown",
    );

    // Spoofed brand placed after declared ftyp boxSize boundary must not be scanned
    const spoofedPastFtyp = buildIsoBmffFtyp("mp42", ["isom", "heic"], 20);
    expect(detectFileMagicBytes(spoofedPastFtyp)).toBe("unknown");
  });

  it("validates WebP, HEIC/HEIF, and .jfif JPEG uploads with strict MIME/ext checks", () => {
    const webpRes = validateUploadFile({
      name: "slip.webp",
      mimeType: "image/webp",
      bytes: WEBP_HEADER,
      allowedKinds: ["jpeg", "png", "webp", "heic"],
    });
    expect(webpRes).toEqual({
      ok: true,
      kind: "webp",
      normalizedMime: "image/webp",
    });

    const jfifRes = validateUploadFile({
      name: "slip.jfif",
      mimeType: "image/jpeg",
      bytes: JPEG_HEADER,
      allowedKinds: ["jpeg", "png", "webp", "heic"],
    });
    expect(jfifRes).toEqual({
      ok: true,
      kind: "jpeg",
      normalizedMime: "image/jpeg",
    });

    const jpgMimeRes = validateUploadFile({
      name: "slip.jfif",
      mimeType: "image/jpg",
      bytes: JPEG_HEADER,
      allowedKinds: ["jpeg"],
    });
    expect(jpgMimeRes).toEqual({
      ok: true,
      kind: "jpeg",
      normalizedMime: "image/jpeg",
    });

    const heicRes = validateUploadFile({
      name: "IMG_0012.HEIC",
      mimeType: "image/heic",
      bytes: HEIC_HEADER,
      allowedKinds: ["jpeg", "png", "webp", "heic"],
    });
    expect(heicRes).toEqual({
      ok: true,
      kind: "heic",
      normalizedMime: "image/heic",
    });

    const heicSeqRes = validateUploadFile({
      name: "burst.heic",
      mimeType: "image/heic-sequence",
      bytes: HEIC_HEADER,
      allowedKinds: ["heic"],
    });
    expect(heicSeqRes).toEqual({
      ok: true,
      kind: "heic",
      normalizedMime: "image/heic",
    });

    const heifRes = validateUploadFile({
      name: "IMG_0013.heif",
      mimeType: "image/heif",
      bytes: HEIF_COMPAT_HEADER,
      allowedKinds: ["heic"],
    });
    expect(heifRes).toEqual({
      ok: true,
      kind: "heic",
      normalizedMime: "image/heif",
    });

    const heifSeqRes = validateUploadFile({
      name: "IMG_0014.heif",
      mimeType: "image/heif-sequence",
      bytes: HEIF_COMPAT_HEADER,
      allowedKinds: ["heic"],
    });
    expect(heifSeqRes).toEqual({
      ok: true,
      kind: "heic",
      normalizedMime: "image/heif",
    });

    const heicOctetStream = validateUploadFile({
      name: "photo.heic",
      mimeType: "application/octet-stream",
      bytes: HEIC_HEADER,
      allowedKinds: ["heic"],
    });
    expect(heicOctetStream).toEqual({
      ok: true,
      kind: "heic",
      normalizedMime: "image/heic",
    });

    // Reject MIME/extension/magic mismatches and CSV spoofing
    expect(
      validateUploadFile({
        name: "spoof.heic",
        mimeType: "image/jpeg",
        bytes: HEIC_HEADER,
        allowedKinds: ["jpeg", "heic"],
      }).ok,
    ).toBe(false);
    expect(
      validateUploadFile({
        name: "spoof.jpg",
        mimeType: "image/heic",
        bytes: HEIC_HEADER,
        allowedKinds: ["jpeg", "heic"],
      }).ok,
    ).toBe(false);
    expect(
      validateUploadFile({
        name: "spoof.webp",
        mimeType: "image/webp",
        bytes: PNG_HEADER,
        allowedKinds: ["png", "webp"],
      }).ok,
    ).toBe(false);
    expect(decodeCsvBytesToText(WEBP_HEADER).ok).toBe(false);
    expect(decodeCsvBytesToText(HEIC_HEADER).ok).toBe(false);

    // Reject WebP/HEIC when not in allowedKinds
    expect(
      validateUploadFile({
        name: "slip.heic",
        mimeType: "image/heic",
        bytes: HEIC_HEADER,
        allowedKinds: ["jpeg", "png"],
      }).ok,
    ).toBe(false);

    expect(resolveNormalizedImageMime("jpeg", "image/jpg")).toBe("image/jpeg");
    expect(resolveNormalizedImageMime("png", "image/png")).toBe("image/png");
    expect(resolveNormalizedImageMime("webp", "image/webp")).toBe("image/webp");
    expect(resolveNormalizedImageMime("heic", "image/heic")).toBe("image/heic");
    expect(resolveNormalizedImageMime("heic", "image/heif")).toBe("image/heif");
  });
});
