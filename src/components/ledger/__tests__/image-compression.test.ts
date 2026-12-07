import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compressImageFileForUpload,
  computeScaledDimensions,
} from "../image-compression";

describe("image-compression", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("computeScaledDimensions", () => {
    it("preserves dimensions when both edges are within maxDimension", () => {
      expect(computeScaledDimensions(1200, 900)).toEqual({
        width: 1200,
        height: 900,
      });
      expect(computeScaledDimensions(1600, 1600)).toEqual({
        width: 1600,
        height: 1600,
      });
    });

    it("scales landscape images proportionally to fit maxDimension", () => {
      expect(computeScaledDimensions(3200, 1600)).toEqual({
        width: 1600,
        height: 800,
      });
      expect(computeScaledDimensions(4000, 3000, 1600)).toEqual({
        width: 1600,
        height: 1200,
      });
    });

    it("scales portrait images proportionally to fit maxDimension", () => {
      expect(computeScaledDimensions(1200, 2400)).toEqual({
        width: 800,
        height: 1600,
      });
    });

    it("guards extreme aspect ratios and invalid dimensions safely", () => {
      expect(computeScaledDimensions(10_000, 2, 1600)).toEqual({
        width: 1600,
        height: 1,
      });
      expect(computeScaledDimensions(0, 100)).toEqual({ width: 0, height: 0 });
      expect(computeScaledDimensions(-50, 200)).toEqual({
        width: 0,
        height: 0,
      });
      expect(computeScaledDimensions(Number.NaN, 500)).toEqual({
        width: 0,
        height: 0,
      });
    });
  });

  describe("compressImageFileForUpload", () => {
    it("falls back cleanly to original file in non-browser SSR environments", async () => {
      const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "slip.jpg", {
        type: "image/jpeg",
      });
      const result = await compressImageFileForUpload(file);
      expect(result).toBe(file);
    });

    it("revokes object URLs cleanly even when image decoding fails", async () => {
      const createObjectURL = vi.fn(() => "blob:mock-slip-url");
      const revokeObjectURL = vi.fn();

      class MockFailingImage {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          this.onerror?.();
        }
      }

      vi.stubGlobal("window", {});
      vi.stubGlobal("document", { createElement: vi.fn() });
      vi.stubGlobal("Image", MockFailingImage);
      vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

      const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "slip.png", {
        type: "image/png",
      });
      const result = await compressImageFileForUpload(file);

      expect(result).toBe(file);
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-slip-url");
    });

    it("compresses via canvas into image/jpeg and revokes object URL", async () => {
      const createObjectURL = vi.fn(() => "blob:mock-ok-url");
      const revokeObjectURL = vi.fn();
      const fillRect = vi.fn();
      const drawImage = vi.fn();

      class MockLoadedImage {
        naturalWidth = 3200;
        naturalHeight = 2400;
        width = 3200;
        height = 2400;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          this.onload?.();
        }
      }

      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: "",
          fillRect,
          drawImage,
        }),
        toBlob: (cb: (b: Blob | null) => void) => {
          cb(new Blob([new Uint8Array(120_000)], { type: "image/jpeg" }));
        },
      };

      vi.stubGlobal("window", {});
      vi.stubGlobal("document", {
        createElement: vi.fn(() => mockCanvas),
      });
      vi.stubGlobal("Image", MockLoadedImage);
      vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

      const largePng = new File([new Uint8Array(800_000)], "receipt.png", {
        type: "image/png",
      });
      const compressed = await compressImageFileForUpload(largePng);

      expect(compressed.name).toBe("receipt.jpg");
      expect(compressed.type).toBe("image/jpeg");
      expect(compressed.size).toBe(120_000);
      expect(mockCanvas.width).toBe(1600);
      expect(mockCanvas.height).toBe(1200);
      expect(fillRect).toHaveBeenCalledWith(0, 0, 1600, 1200);
      expect(drawImage).toHaveBeenCalled();
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-ok-url");
    });

    it("preserves already-small standard .jpg/.jpeg passthrough files and normalizes .jfif/.heic/extensionless JPEGs to .jpg", async () => {
      const createObjectURL = vi.fn(() => "blob:mock-passthrough-url");
      const revokeObjectURL = vi.fn();

      class MockSmallImage {
        naturalWidth = 800;
        naturalHeight = 1200;
        width = 800;
        height = 1200;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          this.onload?.();
        }
      }

      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: "",
          fillRect: vi.fn(),
          drawImage: vi.fn(),
        }),
        toBlob: (cb: (b: Blob | null) => void) => {
          cb(new Blob([new Uint8Array(50_000)], { type: "image/jpeg" }));
        },
      };

      vi.stubGlobal("window", {});
      vi.stubGlobal("document", {
        createElement: vi.fn(() => mockCanvas),
      });
      vi.stubGlobal("Image", MockSmallImage);
      vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

      const standardJpg = new File([new Uint8Array(10_000)], "slip.JPG", {
        type: "image/jpeg",
        lastModified: 1_700_000_000_000,
      });
      expect(await compressImageFileForUpload(standardJpg)).toBe(standardJpg);

      const standardJpeg = new File([new Uint8Array(10_000)], "slip.jpeg", {
        type: "image/jpeg",
        lastModified: 1_700_000_000_000,
      });
      expect(await compressImageFileForUpload(standardJpeg)).toBe(standardJpeg);

      const jfifJpeg = new File([new Uint8Array(10_000)], "slip.jfif", {
        type: "image/jpeg",
        lastModified: 1_700_000_000_123,
      });
      const normalizedJfif = await compressImageFileForUpload(jfifJpeg);
      expect(normalizedJfif).not.toBe(jfifJpeg);
      expect(normalizedJfif.name).toBe("slip.jpg");
      expect(normalizedJfif.type).toBe("image/jpeg");
      expect(normalizedJfif.size).toBe(10_000);
      expect(normalizedJfif.lastModified).toBe(1_700_000_000_123);

      const heicNamedJpeg = new File([new Uint8Array(10_000)], "IMG_0042.heic", {
        type: "image/jpeg",
        lastModified: 1_700_000_000_456,
      });
      const normalizedHeicNamed = await compressImageFileForUpload(heicNamedJpeg);
      expect(normalizedHeicNamed.name).toBe("IMG_0042.jpg");
      expect(normalizedHeicNamed.type).toBe("image/jpeg");

      const extensionlessJpeg = new File([new Uint8Array(10_000)], "iphone-slip", {
        type: "image/jpeg",
        lastModified: 1_700_000_000_789,
      });
      const normalizedNoExt = await compressImageFileForUpload(extensionlessJpeg);
      expect(normalizedNoExt.name).toBe("iphone-slip.jpg");
      expect(normalizedNoExt.type).toBe("image/jpeg");
    });

    it("decodes WebP and HEIC (including empty MIME from iOS) to JPEG when browser supports decoding, and falls back when unsupported", async () => {
      const createObjectURL = vi.fn(() => "blob:mock-ios-url");
      const revokeObjectURL = vi.fn();

      class MockDecodableImage {
        naturalWidth = 1000;
        naturalHeight = 2000;
        width = 1000;
        height = 2000;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          this.onload?.();
        }
      }

      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: "",
          fillRect: vi.fn(),
          drawImage: vi.fn(),
        }),
        toBlob: (cb: (b: Blob | null) => void) => {
          cb(new Blob([new Uint8Array(60_000)], { type: "image/jpeg" }));
        },
      };

      vi.stubGlobal("window", {});
      vi.stubGlobal("document", {
        createElement: vi.fn(() => mockCanvas),
      });
      vi.stubGlobal("Image", MockDecodableImage);
      vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

      const webpFile = new File([new Uint8Array(200_000)], "slip.webp", {
        type: "image/webp",
      });
      const compressedWebp = await compressImageFileForUpload(webpFile);
      expect(compressedWebp.name).toBe("slip.jpg");
      expect(compressedWebp.type).toBe("image/jpeg");
      expect(compressedWebp.size).toBe(60_000);

      const emptyMimeHeic = new File([new Uint8Array(40_000)], "IMG_1001.HEIC", {
        type: "",
      });
      const compressedHeic = await compressImageFileForUpload(emptyMimeHeic);
      expect(compressedHeic.name).toBe("IMG_1001.jpg");
      expect(compressedHeic.type).toBe("image/jpeg");
      expect(compressedHeic.size).toBe(60_000);

      // Simulate desktop Chromium where Image cannot decode HEIC
      class MockUnsupportedHeicImage {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          this.onerror?.();
        }
      }
      vi.stubGlobal("Image", MockUnsupportedHeicImage);

      const rawHeic = new File([new Uint8Array(40_000)], "IMG_1002.heic", {
        type: "image/heic",
      });
      const fallbackHeic = await compressImageFileForUpload(rawHeic);
      expect(fallbackHeic).toBe(rawHeic);

      // Non-image files are returned immediately without attempting object URL decode
      const callsBeforeCsv = createObjectURL.mock.calls.length;
      const csvFile = new File(["date,amount\n2026-12-01,100"], "stmt.csv", {
        type: "text/csv",
      });
      expect(await compressImageFileForUpload(csvFile)).toBe(csvFile);
      expect(createObjectURL.mock.calls.length).toBe(callsBeforeCsv);
    });
  });
});
