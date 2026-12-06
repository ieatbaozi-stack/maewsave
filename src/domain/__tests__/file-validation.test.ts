import { describe, expect, it } from "vitest";
import {
  decodeCsvBytesToText,
  detectFileMagicBytes,
  MAX_UPLOAD_PAYLOAD_BYTES,
  validateUploadFile,
} from "../file-validation";

const JPEG_HEADER = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const PDF_HEADER = new TextEncoder().encode("%PDF-1.7\n%sample");
const GIF_HEADER = new TextEncoder().encode("GIF89a\x01\x00");
const ZIP_HEADER = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const EXE_HEADER = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00]);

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
});
