import { describe, expect, it } from "vitest";
import {
  buildResizedFileName,
  calculateResizedDimensions,
  isSupportedImageFile,
} from "./image-resizer";

describe("image-resizer pure helpers", () => {
  it("preserves dimensions when image already fits within maxDimension", () => {
    expect(calculateResizedDimensions(1200, 900, 1600)).toEqual({
      width: 1200,
      height: 900,
      resized: false,
    });
  });

  it("scales portrait images proportionally by height", () => {
    expect(calculateResizedDimensions(1800, 3200, 1600)).toEqual({
      width: 900,
      height: 1600,
      resized: true,
    });
  });

  it("scales landscape images proportionally by width", () => {
    expect(calculateResizedDimensions(4000, 3000, 1600)).toEqual({
      width: 1600,
      height: 1200,
      resized: true,
    });
  });

  it("throws on invalid non-positive dimensions", () => {
    expect(() => calculateResizedDimensions(0, 1200, 1600)).toThrow();
    expect(() => calculateResizedDimensions(1200, -10, 1600)).toThrow();
  });

  it("validates supported MIME types and fallback extensions", () => {
    expect(isSupportedImageFile({ type: "image/jpeg", name: "nota.jpg" })).toBe(true);
    expect(isSupportedImageFile({ type: "image/png", name: "nota.png" })).toBe(true);
    expect(isSupportedImageFile({ type: "image/webp", name: "nota.webp" })).toBe(true);
    expect(isSupportedImageFile({ type: "", name: "foto.JPEG" })).toBe(true);
    expect(isSupportedImageFile({ type: "application/pdf", name: "doc.pdf" })).toBe(false);
    expect(isSupportedImageFile({ type: "image/heic", name: "foto.heic" })).toBe(false);
  });

  it("builds normalized filename for target MIME type", () => {
    expect(buildResizedFileName("caderno-aula-01.png", "image/jpeg")).toBe(
      "caderno-aula-01.jpg",
    );
    expect(buildResizedFileName("   ", "image/jpeg")).toBe("pagina.jpg");
    expect(buildResizedFileName("anotacao", "image/webp")).toBe("anotacao.webp");
  });
});
