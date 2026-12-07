import { MAX_UPLOAD_PAYLOAD_BYTES } from "@/domain/file-validation";

export const DEFAULT_IMAGE_MAX_DIMENSION = 1600;
export const DEFAULT_IMAGE_TARGET_MAX_BYTES = 450 * 1024; // ~450 KB target (300-500 KB range)
export const DEFAULT_IMAGE_INITIAL_QUALITY = 0.85;
export const DEFAULT_IMAGE_MIN_QUALITY = 0.42;

export interface ScaledImageDimensions {
  width: number;
  height: number;
}

export interface CompressImageOptions {
  maxDimension?: number;
  targetMaxBytes?: number;
  maxAllowedBytes?: number;
  initialQuality?: number;
  minQuality?: number;
}

/**
 * Computes proportional dimensions constrained to `maxDimension` on the longest edge.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension = DEFAULT_IMAGE_MAX_DIMENSION,
): ScaledImageDimensions {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return { width: 0, height: 0 };
  }

  const safeMax =
    Number.isFinite(maxDimension) && maxDimension > 0
      ? Math.round(maxDimension)
      : DEFAULT_IMAGE_MAX_DIMENSION;

  const roundedWidth = Math.max(1, Math.round(width));
  const roundedHeight = Math.max(1, Math.round(height));

  if (roundedWidth <= safeMax && roundedHeight <= safeMax) {
    return { width: roundedWidth, height: roundedHeight };
  }

  if (roundedWidth >= roundedHeight) {
    const scale = safeMax / roundedWidth;
    return {
      width: safeMax,
      height: Math.max(1, Math.round(roundedHeight * scale)),
    };
  }

  const scale = safeMax / roundedHeight;
  return {
    width: Math.max(1, Math.round(roundedWidth * scale)),
    height: safeMax,
  };
}

export function toJpegFileName(originalName: string): string {
  const trimmed = originalName.trim();
  if (!trimmed) {
    return "upload.jpg";
  }
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0) {
    return `${trimmed}.jpg`;
  }
  return `${trimmed.slice(0, lastDot)}.jpg`;
}

function hasStandardJpegExtension(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return lower.endsWith(".jpg") || lower.endsWith(".jpeg");
}

function loadHtmlImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("IMAGE_DECODE_FAILED"));
    };

    img.src = objectUrl;
  });
}

function encodeCanvasAsJpeg(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}

function buildQualityLadder(initialQuality: number, minQuality: number): number[] {
  const start = Math.min(0.95, Math.max(0.2, initialQuality));
  const floor = Math.min(start, Math.max(0.2, minQuality));
  const candidates = [start, 0.72, 0.6, 0.5, floor];
  const unique: number[] = [];

  for (const q of candidates) {
    const clamped = Math.round(Math.max(floor, Math.min(start, q)) * 100) / 100;
    if (!unique.includes(clamped)) {
      unique.push(clamped);
    }
  }
  unique.sort((a, b) => b - a);
  return unique;
}

/**
 * Compresses an image File in-browser using HTMLCanvasElement (`image/jpeg`, max 1600px edge,
 * targeting ~300-500 KB and strictly `< MAX_UPLOAD_PAYLOAD_BYTES`). Falls back cleanly on SSR/errors.
 */
export async function compressImageFileForUpload(
  file: File,
  options: CompressImageOptions = {},
): Promise<File> {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof URL.revokeObjectURL !== "function"
  ) {
    return file;
  }

  const normalizedMime = file.type.trim().toLowerCase();
  const isGenericOctetStream = normalizedMime === "application/octet-stream";
  if (
    normalizedMime &&
    !normalizedMime.startsWith("image/") &&
    !(
      isGenericOctetStream &&
      /\.(?:jpe?g|jfif|png|webp|heic|heif)$/i.test(file.name.trim())
    )
  ) {
    return file;
  }

  const maxDimension = options.maxDimension ?? DEFAULT_IMAGE_MAX_DIMENSION;
  const targetMaxBytes = options.targetMaxBytes ?? DEFAULT_IMAGE_TARGET_MAX_BYTES;
  const maxAllowedBytes = Math.min(
    MAX_UPLOAD_PAYLOAD_BYTES - 1,
    options.maxAllowedBytes ?? MAX_UPLOAD_PAYLOAD_BYTES - 1,
  );
  const initialQuality =
    options.initialQuality ?? DEFAULT_IMAGE_INITIAL_QUALITY;
  const minQuality = options.minQuality ?? DEFAULT_IMAGE_MIN_QUALITY;

  let img: HTMLImageElement;
  try {
    img = await loadHtmlImageFromFile(file);
  } catch {
    return file;
  }

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  let dims = computeScaledDimensions(naturalW, naturalH, maxDimension);
  if (dims.width <= 0 || dims.height <= 0) {
    return file;
  }

  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    const qualities = buildQualityLadder(initialQuality, minQuality);
    let bestBlob: Blob | null = null;

    for (let pass = 0; pass < 3; pass += 1) {
      canvas.width = dims.width;
      canvas.height = dims.height;

      // Paint solid white background before drawing so transparent PNGs convert cleanly to JPEG
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, dims.width, dims.height);
      ctx.drawImage(img, 0, 0, dims.width, dims.height);

      for (const quality of qualities) {
        const blob = await encodeCanvasAsJpeg(canvas, quality);
        if (!blob) {
          continue;
        }
        if (!bestBlob || blob.size < bestBlob.size) {
          bestBlob = blob;
        }
        if (blob.size <= targetMaxBytes && blob.size <= maxAllowedBytes) {
          bestBlob = blob;
          break;
        }
      }

      if (bestBlob && bestBlob.size <= maxAllowedBytes && bestBlob.size <= targetMaxBytes) {
        break;
      }

      if (bestBlob && bestBlob.size <= maxAllowedBytes && pass >= 1) {
        break;
      }

      const nextMaxEdge = Math.max(480, Math.round(Math.max(dims.width, dims.height) * 0.72));
      dims = computeScaledDimensions(dims.width, dims.height, nextMaxEdge);
    }

    if (!bestBlob) {
      return file;
    }

    if (
      normalizedMime === "image/jpeg" &&
      file.size <= targetMaxBytes &&
      file.size <= maxAllowedBytes &&
      file.size <= bestBlob.size
    ) {
      if (hasStandardJpegExtension(file.name)) {
        return file;
      }
      return new File([file], toJpegFileName(file.name), {
        type: "image/jpeg",
        lastModified: file.lastModified || Date.now(),
      });
    }

    return new File([bestBlob], toJpegFileName(file.name), {
      type: "image/jpeg",
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    return file;
  }
}
