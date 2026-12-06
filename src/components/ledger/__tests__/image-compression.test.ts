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
  });
});
