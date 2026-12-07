export const MAX_UPLOAD_PAYLOAD_BYTES = 4 * 1024 * 1024; // 4 MiB (< 4.5 MB Vercel limit)

export type DetectedMagicKind =
  | "jpeg"
  | "png"
  | "webp"
  | "heic"
  | "pdf"
  | "svg"
  | "html"
  | "zip"
  | "exe"
  | "gif"
  | "unknown";

export type AllowedImageKind = "jpeg" | "png" | "webp" | "heic";
export type AllowedUploadKind = AllowedImageKind | "pdf" | "csv";
export type NormalizedImageMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/heic"
  | "image/heif";

export interface ValidateUploadFileInput {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  allowedKinds: readonly AllowedUploadKind[];
}

export type ValidateUploadFileResult =
  | {
      ok: true;
      kind: AllowedUploadKind;
      normalizedMime: string;
      decodedCsvText?: string;
    }
  | {
      ok: false;
      code: "EMPTY_FILE" | "PAYLOAD_TOO_LARGE" | "INVALID_FILE_TYPE";
      message: string;
    };

export type DecodeCsvResult =
  | {
      ok: true;
      text: string;
      encoding: "utf-8" | "windows-874";
    }
  | {
      ok: false;
      error: string;
    };

const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const; // RIFF
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const; // WEBP
const FTYP_MAGIC = [0x66, 0x74, 0x79, 0x70] as const; // ftyp
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
const GIF87_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] as const; // GIF87a
const GIF89_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] as const; // GIF89a
const ZIP_LOCAL_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const;
const ZIP_EMPTY_MAGIC = [0x50, 0x4b, 0x05, 0x06] as const;
const MZ_EXE_MAGIC = [0x4d, 0x5a] as const;
const ELF_EXE_MAGIC = [0x7f, 0x45, 0x4c, 0x46] as const;

const HEIC_FTYP_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "mif1",
  "msf1",
  "heis",
  "hevm",
  "hevs",
]);

const BINARY_OR_ACTIVE_KINDS = new Set<DetectedMagicKind>([
  "jpeg",
  "png",
  "webp",
  "heic",
  "pdf",
  "svg",
  "html",
  "zip",
  "exe",
  "gif",
]);

const ALLOWED_MIMES_BY_KIND: Record<AllowedUploadKind, readonly string[]> = {
  jpeg: ["image/jpeg", "image/jpg"],
  png: ["image/png"],
  webp: ["image/webp"],
  heic: [
    "image/heic",
    "image/heif",
    "image/heic-sequence",
    "image/heif-sequence",
  ],
  pdf: ["application/pdf"],
  csv: [
    "text/csv",
    "application/csv",
    "text/plain",
    "application/vnd.ms-excel",
  ],
};

const ALLOWED_EXTENSIONS_BY_KIND: Record<AllowedUploadKind, readonly string[]> = {
  jpeg: [".jpg", ".jpeg", ".jfif"],
  png: [".png"],
  webp: [".webp"],
  heic: [".heic", ".heif"],
  pdf: [".pdf"],
  csv: [".csv"],
};

const BLOCKED_EXTENSIONS = new Set([
  ".svg",
  ".html",
  ".htm",
  ".xhtml",
  ".xml",
  ".js",
  ".mjs",
  ".cjs",
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".sh",
  ".zip",
  ".gif",
]);

function matchesBytesAt(
  bytes: Uint8Array,
  offset: number,
  signature: readonly number[],
): boolean {
  if (offset < 0 || bytes.length < offset + signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) {
      return false;
    }
  }
  return true;
}

function startsWithBytes(
  bytes: Uint8Array,
  signature: readonly number[],
): boolean {
  return matchesBytesAt(bytes, 0, signature);
}

function readUint32Be(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function readFourCc(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  );
}

function isWebpMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    matchesBytesAt(bytes, 0, RIFF_MAGIC) &&
    matchesBytesAt(bytes, 8, WEBP_MAGIC)
  );
}

function isHeicMagic(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || !matchesBytesAt(bytes, 4, FTYP_MAGIC)) {
    return false;
  }
  const boxSize = readUint32Be(bytes, 0);
  if (boxSize < 12) {
    return false;
  }
  if (HEIC_FTYP_BRANDS.has(readFourCc(bytes, 8))) {
    return true;
  }
  const ftypEnd = Math.min(boxSize, bytes.length);
  for (let offset = 16; offset + 4 <= ftypEnd; offset += 4) {
    if (HEIC_FTYP_BRANDS.has(readFourCc(bytes, offset))) {
      return true;
    }
  }
  return false;
}

function stripUtf8BomPrefix(bytes: Uint8Array): Uint8Array {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    return bytes.subarray(3);
  }
  return bytes;
}

function stripLeadingWhitespaceAndComments(text: string): string {
  return text.replace(/^(?:\s|<!--[\s\S]*?-->)+/g, "").toLowerCase();
}

function readAsciiPreview(bytes: Uint8Array, maxBytes = 2048): string {
  const slice = stripUtf8BomPrefix(bytes).subarray(0, maxBytes);
  let out = "";
  for (let i = 0; i < slice.length; i += 1) {
    const code = slice[i] ?? 0;
    if (code === 0) {
      return "";
    }
    out += String.fromCharCode(code);
  }
  return stripLeadingWhitespaceAndComments(out);
}

function hasActiveMarkupPrefix(text: string): boolean {
  const trimmedLowerText = stripLeadingWhitespaceAndComments(text);
  return (
    trimmedLowerText.startsWith("<svg") ||
    trimmedLowerText.startsWith("<html") ||
    trimmedLowerText.startsWith("<!doctype") ||
    trimmedLowerText.startsWith("<script") ||
    (trimmedLowerText.startsWith("<?xml") && trimmedLowerText.includes("<svg"))
  );
}

/**
 * Inspects leading file bytes to classify binary signatures and active markup payloads.
 */
export function detectFileMagicBytes(bytes: Uint8Array): DetectedMagicKind {
  if (bytes.length === 0) {
    return "unknown";
  }

  if (startsWithBytes(bytes, JPEG_MAGIC)) {
    return "jpeg";
  }
  if (startsWithBytes(bytes, PNG_MAGIC)) {
    return "png";
  }
  if (isWebpMagic(bytes)) {
    return "webp";
  }
  if (isHeicMagic(bytes)) {
    return "heic";
  }
  if (startsWithBytes(bytes, PDF_MAGIC)) {
    return "pdf";
  }
  if (startsWithBytes(bytes, GIF87_MAGIC) || startsWithBytes(bytes, GIF89_MAGIC)) {
    return "gif";
  }
  if (
    startsWithBytes(bytes, ZIP_LOCAL_MAGIC) ||
    startsWithBytes(bytes, ZIP_EMPTY_MAGIC)
  ) {
    return "zip";
  }
  if (
    startsWithBytes(bytes, MZ_EXE_MAGIC) ||
    startsWithBytes(bytes, ELF_EXE_MAGIC)
  ) {
    return "exe";
  }

  const preview = readAsciiPreview(bytes);
  if (
    preview.startsWith("<svg") ||
    (preview.startsWith("<?xml") && preview.includes("<svg"))
  ) {
    return "svg";
  }
  if (
    preview.startsWith("<!doctype") ||
    preview.startsWith("<html") ||
    preview.startsWith("<script")
  ) {
    return "html";
  }

  return "unknown";
}

function hasDisallowedBinaryControlBytes(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    if (byte === 0x00) {
      return true;
    }
    // Reject non-whitespace ASCII control bytes (allow \t=0x09, \n=0x0a, \r=0x0d)
    if (
      (byte >= 0x01 && byte <= 0x08) ||
      byte === 0x0b ||
      byte === 0x0c ||
      (byte >= 0x0e && byte <= 0x1f) ||
      byte === 0x7f
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and decodes raw CSV bytes as UTF-8 (with BOM stripping) or Windows-874 / TIS-620.
 */
export function decodeCsvBytesToText(bytes: Uint8Array): DecodeCsvResult {
  if (bytes.length === 0) {
    return { ok: false, error: "CSV payload is empty" };
  }
  if (hasDisallowedBinaryControlBytes(bytes)) {
    return { ok: false, error: "CSV payload contains binary or NUL bytes" };
  }

  const magic = detectFileMagicBytes(bytes);
  if (BINARY_OR_ACTIVE_KINDS.has(magic)) {
    return { ok: false, error: `Rejected ${magic} payload for CSV` };
  }

  let text: string;
  let encoding: "utf-8" | "windows-874";

  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    encoding = "utf-8";
  } catch {
    try {
      text = new TextDecoder("windows-874", { fatal: false }).decode(bytes);
      if (text.includes("\uFFFD")) {
        return { ok: false, error: "CSV contains undecodable byte sequences" };
      }
      encoding = "windows-874";
    } catch {
      return { ok: false, error: "Unable to decode CSV text encoding" };
    }
  }

  const stripped = text.startsWith("\uFEFF") ? text.slice(1) : text;
  if (stripped.trim().length === 0) {
    return { ok: false, error: "CSV payload contains no readable text" };
  }

  const trimmedLower = stripped.trimStart().toLowerCase();
  if (hasActiveMarkupPrefix(trimmedLower)) {
    return { ok: false, error: "Rejected active markup payload in CSV" };
  }

  return { ok: true, text: stripped, encoding };
}

function getNormalizedExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot < 0) {
    return "";
  }
  return trimmed.slice(lastDot);
}

function normalizeMimeType(mimeType: string): string {
  return mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
}

/**
 * Enforces file size (< 4.5MB Vercel limit), extension, MIME allowlist, and Magic Bytes.
 */
export function validateUploadFile(
  input: ValidateUploadFileInput,
): ValidateUploadFileResult {
  const { name, mimeType, bytes, allowedKinds } = input;

  if (bytes.byteLength === 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      message: "Uploaded file is empty",
    };
  }

  if (bytes.byteLength > MAX_UPLOAD_PAYLOAD_BYTES) {
    return {
      ok: false,
      code: "PAYLOAD_TOO_LARGE",
      message: "Uploaded file exceeds 4 MiB limit",
    };
  }

  const ext = getNormalizedExtension(name);
  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      code: "INVALID_FILE_TYPE",
      message: "File extension is not allowed",
    };
  }

  const normalizedMime = normalizeMimeType(mimeType);
  if (
    normalizedMime === "image/svg+xml" ||
    normalizedMime === "text/html" ||
    normalizedMime === "application/xhtml+xml" ||
    normalizedMime === "application/javascript" ||
    normalizedMime === "text/javascript"
  ) {
    return {
      ok: false,
      code: "INVALID_FILE_TYPE",
      message: "MIME type is not allowed",
    };
  }

  const magic = detectFileMagicBytes(bytes);
  if (
    magic === "svg" ||
    magic === "html" ||
    magic === "zip" ||
    magic === "exe" ||
    magic === "gif"
  ) {
    return {
      ok: false,
      code: "INVALID_FILE_TYPE",
      message: `Rejected ${magic} file signature`,
    };
  }

  const hasExplicitMime =
    normalizedMime.length > 0 && normalizedMime !== "application/octet-stream";

  for (const kind of allowedKinds) {
    const allowedMimes = ALLOWED_MIMES_BY_KIND[kind];
    const allowedExts = ALLOWED_EXTENSIONS_BY_KIND[kind];

    if (hasExplicitMime && !allowedMimes.includes(normalizedMime)) {
      continue;
    }

    if (ext && !allowedExts.includes(ext)) {
      continue;
    }

    if (!hasExplicitMime && !ext && kind === "csv") {
      continue;
    }

    if (kind === "jpeg" || kind === "png" || kind === "webp" || kind === "pdf") {
      if (magic !== kind) {
        continue;
      }
      const resolvedMime =
        kind === "jpeg"
          ? "image/jpeg"
          : hasExplicitMime
            ? normalizedMime
            : allowedMimes[0] ?? "application/octet-stream";
      return {
        ok: true,
        kind,
        normalizedMime: resolvedMime,
      };
    }

    if (kind === "heic") {
      if (magic !== "heic") {
        continue;
      }
      const normalizedHeicMime =
        (hasExplicitMime &&
          (normalizedMime === "image/heif" ||
            normalizedMime === "image/heif-sequence")) ||
        (!hasExplicitMime && ext === ".heif")
          ? "image/heif"
          : "image/heic";
      return {
        ok: true,
        kind: "heic",
        normalizedMime: normalizedHeicMime,
      };
    }

    if (kind === "csv") {
      if (magic !== "unknown") {
        continue;
      }
      const decoded = decodeCsvBytesToText(bytes);
      if (!decoded.ok) {
        continue;
      }
      return {
        ok: true,
        kind: "csv",
        normalizedMime: hasExplicitMime ? normalizedMime : "text/csv",
        decodedCsvText: decoded.text,
      };
    }
  }

  return {
    ok: false,
    code: "INVALID_FILE_TYPE",
    message: "File signature or MIME type does not match allowed formats",
  };
}

/**
 * Maps a validated image upload kind and normalized MIME type to an AI-supported MIME literal.
 */
export function resolveNormalizedImageMime(
  kind: AllowedImageKind,
  normalizedMime: string,
): NormalizedImageMime {
  switch (kind) {
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "heic":
      return normalizedMime === "image/heif" ? "image/heif" : "image/heic";
  }
}
