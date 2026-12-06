import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  type AllowedMimeType,
} from "@/modules/transcription/types";
import { formatPayloadLimitMb } from "@/shared/public-demo";
import type { ResizeImageResult } from "./types";

export const DEFAULT_MAX_DIMENSION = 1600;
export const COMPRESSION_SKIP_THRESHOLD_BYTES = 700 * 1024;
const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52] as const;

class ImageResizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageResizeError";
  }
}

const SUPPORTED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;

export function isSupportedImageFile(
  file: Pick<File, "type" | "name">,
): boolean {
  if (file.type) {
    return (ALLOWED_MIME_TYPES as readonly string[]).includes(
      file.type.toLowerCase(),
    );
  }

  const lowerName = file.name.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

export function calculateResizedDimensions(
  width: number,
  height: number,
  maxDimension: number = DEFAULT_MAX_DIMENSION,
): { width: number; height: number; resized: boolean } {
  if (width <= 0 || height <= 0 || maxDimension <= 0) {
    throw new Error("Dimensões de imagem inválidas.");
  }

  const longestSide = Math.max(width, height);
  if (longestSide <= maxDimension) {
    return { width, height, resized: false };
  }

  const ratio = maxDimension / longestSide;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    resized: true,
  };
}

export function buildResizedFileName(
  originalName: string,
  mimeType: AllowedMimeType,
): string {
  const trimmed = originalName.trim();
  const baseName = trimmed.replace(/\.[^.]+$/, "") || "pagina";
  const extension =
    mimeType === "image/png"
      ? ".png"
      : mimeType === "image/webp"
        ? ".webp"
        : ".jpg";

  return `${baseName}${extension}`;
}

async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(
          new ImageResizeError(
            `Não foi possível ler a imagem "${file.name}".`,
          ),
        );
      element.src = objectUrl;
    });

    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedMimeType,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new ImageResizeError("Falha ao comprimir imagem no navegador."),
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export async function resizeImageForUpload(
  file: File,
  options?: {
    maxDimension?: number;
    maxBytes?: number;
  },
): Promise<ResizeImageResult> {
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const maxBytes = options?.maxBytes ?? MAX_FILE_SIZE_BYTES;

  if (!isSupportedImageFile(file)) {
    throw new ImageResizeError(
      `Formato não suportado em "${file.name}". Use JPG, PNG ou WebP.`,
    );
  }

  if (file.size === 0) {
    throw new ImageResizeError(`O arquivo "${file.name}" está vazio.`);
  }

  const decoded = await decodeImageSource(file);

  try {
    const target = calculateResizedDimensions(
      decoded.width,
      decoded.height,
      maxDimension,
    );

    const isAllowedDeclaredType = (ALLOWED_MIME_TYPES as readonly string[]).includes(
      file.type.toLowerCase(),
    );

    if (
      !target.resized &&
      isAllowedDeclaredType &&
      file.size <= COMPRESSION_SKIP_THRESHOLD_BYTES &&
      file.size <= maxBytes
    ) {
      return {
        file,
        originalSizeBytes: file.size,
        sizeBytes: file.size,
        width: decoded.width,
        height: decoded.height,
        wasCompressed: false,
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;

    const context = canvas.getContext("2d");
    if (!context) {
      throw new ImageResizeError(
        "Canvas 2D indisponível para otimizar a imagem.",
      );
    }

    // Fill white background before JPEG encoding so transparent PNGs stay clean.
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, target.width, target.height);
    context.drawImage(decoded.source, 0, 0, target.width, target.height);

    let bestBlob: Blob | null = null;
    for (const quality of QUALITY_STEPS) {
      const candidate = await canvasToBlob(canvas, "image/jpeg", quality);
      bestBlob = candidate;
      if (candidate.size <= maxBytes) {
        break;
      }
    }

    if (!bestBlob) {
      throw new ImageResizeError(`Não foi possível otimizar "${file.name}".`);
    }

    if (
      !target.resized &&
      isAllowedDeclaredType &&
      file.size <= maxBytes &&
      bestBlob.size >= file.size
    ) {
      return {
        file,
        originalSizeBytes: file.size,
        sizeBytes: file.size,
        width: decoded.width,
        height: decoded.height,
        wasCompressed: false,
      };
    }

    if (bestBlob.size > maxBytes) {
      throw new ImageResizeError(
        `"${file.name}" permanece acima de ${formatPayloadLimitMb(maxBytes)} mesmo após compressão.`,
      );
    }

    const resizedFile = new File(
      [bestBlob],
      buildResizedFileName(file.name, "image/jpeg"),
      {
        type: "image/jpeg",
        lastModified: file.lastModified,
      },
    );

    return {
      file: resizedFile,
      originalSizeBytes: file.size,
      sizeBytes: resizedFile.size,
      width: target.width,
      height: target.height,
      wasCompressed: true,
    };
  } catch (error) {
    if (error instanceof ImageResizeError) {
      throw error;
    }
    throw new ImageResizeError(`Não foi possível processar "${file.name}".`);
  } finally {
    decoded.cleanup();
  }
}
