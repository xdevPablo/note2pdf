import { AppError } from "@/shared/errors";
import {
  DEFAULT_LOCAL_UPLOAD_LIMITS,
  formatPayloadLimitMb,
  type UploadLimits,
} from "@/shared/public-demo";
import {
  ALLOWED_MIME_TYPES,
  MAX_REFINE_MARKDOWN_CHARS,
  type AllowedMimeType,
  type TranscriptionLocale,
  type ValidatedImageInput,
} from "./types";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const MAX_UPLOADED_FILE_NAME_LENGTH = 120;
const MAX_PAGE_NUMBER = 100;
const MAX_SHORT_FIELD_LENGTH = 16;
const STRICT_CONTENT_LENGTH_REGEX = /^\d+$/;
const ALLOWED_TRANSCRIBE_FORM_KEYS: ReadonlySet<string> = new Set([
  "images",
  "locale",
]);
const ALLOWED_REFINE_FORM_KEYS: ReadonlySet<string> = new Set([
  "image",
  "markdown",
  "locale",
  "pageNumber",
]);

export async function readBoundedMultipartFormData(params: {
  request: Request;
  maxBytes: number;
  payloadTooLargeMessage: string;
  parseErrorMessage: string;
}): Promise<FormData> {
  const { request, maxBytes, payloadTooLargeMessage, parseErrorMessage } =
    params;

  if (request.signal.aborted) {
    throw new AppError(
      "REQUEST_ABORTED",
      499,
      "Requisição cancelada pelo cliente.",
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  const rawContentLength = request.headers.get("content-length")?.trim();
  if (rawContentLength && STRICT_CONTENT_LENGTH_REGEX.test(rawContentLength)) {
    const declaredLength = Number.parseInt(rawContentLength, 10);
    if (Number.isSafeInteger(declaredLength) && declaredLength > maxBytes) {
      throw new AppError("PAYLOAD_TOO_LARGE", 413, payloadTooLargeMessage);
    }
  }

  if (!request.body) {
    throw new AppError("INVALID_FILE_TYPE", 400, parseErrorMessage);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const onAbort = () => {
    void reader.cancel().catch(() => undefined);
  };
  request.signal.addEventListener("abort", onAbort, { once: true });

  try {
    while (true) {
      if (request.signal.aborted) {
        await reader.cancel().catch(() => undefined);
        throw new AppError(
          "REQUEST_ABORTED",
          499,
          "Requisição cancelada pelo cliente.",
        );
      }

      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      if (value && value.byteLength > 0) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new AppError("PAYLOAD_TOO_LARGE", 413, payloadTooLargeMessage);
        }
        chunks.push(value);
      }
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (request.signal.aborted) {
      throw new AppError(
        "REQUEST_ABORTED",
        499,
        "Requisição cancelada pelo cliente.",
        { cause: error },
      );
    }
    throw new AppError("INVALID_FILE_TYPE", 400, parseErrorMessage, {
      cause: error,
    });
  } finally {
    request.signal.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }

  const buffer = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return await new Response(buffer, {
      headers: { "content-type": contentType },
    }).formData();
  } catch (error) {
    if (request.signal.aborted) {
      throw new AppError(
        "REQUEST_ABORTED",
        499,
        "Requisição cancelada pelo cliente.",
        { cause: error },
      );
    }
    throw new AppError("INVALID_FILE_TYPE", 400, parseErrorMessage, {
      cause: error,
    });
  }
}

export function sanitizeUploadedFileName(
  rawName: string | null | undefined,
  index: number,
): string {
  const fallback = `pagina-${String(index + 1).padStart(2, "0")}.jpg`;
  if (!rawName) {
    return fallback;
  }

  const cleaned = rawName
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/[\\/]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return fallback;
  }

  if (cleaned.length <= MAX_UPLOADED_FILE_NAME_LENGTH) {
    return cleaned;
  }

  const extMatch = cleaned.match(/(\.[a-z0-9]{1,8})$/i);
  const ext = extMatch ? extMatch[1] : "";
  const maxBaseLength = Math.max(
    1,
    MAX_UPLOADED_FILE_NAME_LENGTH - ext.length,
  );
  const base = cleaned
    .slice(0, cleaned.length - ext.length)
    .slice(0, maxBaseLength)
    .trimEnd();
  return `${base || "pagina"}${ext}`;
}

export function isAllowedMimeType(value: string): value is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(value);
}

export function detectImageMimeFromMagicBytes(
  bytes: Uint8Array,
): AllowedMimeType | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    bytes.length >= PNG_SIGNATURE.length &&
    PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return "image/webp";
  }

  return null;
}

export function normalizeLocale(
  raw: FormDataEntryValue | string | null | undefined,
): TranscriptionLocale {
  return raw === "en" ? "en" : "pt-BR";
}

export function extractImageFilesFromFormData(formData: FormData): File[] {
  let localeCount = 0;
  const files: File[] = [];

  for (const [key, entry] of formData.entries()) {
    if (!ALLOWED_TRANSCRIBE_FORM_KEYS.has(key)) {
      throw new AppError(
        "INVALID_INPUT",
        400,
        "Campos inesperados na requisição de transcrição.",
      );
    }

    if (key === "locale") {
      localeCount += 1;
      if (
        localeCount > 1 ||
        typeof entry !== "string" ||
        entry.length > MAX_SHORT_FIELD_LENGTH
      ) {
        throw new AppError(
          "INVALID_INPUT",
          400,
          "Parâmetro de idioma inválido.",
        );
      }
      continue;
    }

    if (!(entry instanceof File)) {
      throw new AppError(
        "INVALID_FILE_TYPE",
        400,
        "Formato não suportado. Envie imagens JPG, PNG ou WebP.",
      );
    }
    files.push(entry);
  }

  return files;
}

export async function validateImageFiles(
  files: readonly File[],
  limits: UploadLimits = DEFAULT_LOCAL_UPLOAD_LIMITS,
): Promise<ValidatedImageInput[]> {
  const { maxFilesPerRequest, maxFileSizeBytes, maxTotalPayloadBytes } = limits;
  const maxFileLabel = formatPayloadLimitMb(maxFileSizeBytes);
  const maxTotalLabel = formatPayloadLimitMb(maxTotalPayloadBytes);

  if (files.length === 0) {
    throw new AppError(
      "MISSING_FILES",
      400,
      "Envie pelo menos uma imagem para transcrição.",
    );
  }

  if (files.length > maxFilesPerRequest) {
    throw new AppError(
      "TOO_MANY_FILES",
      400,
      `Envie no máximo ${maxFilesPerRequest} imagens por requisição.`,
    );
  }

  const validated: ValidatedImageInput[] = [];
  let totalBytes = 0;

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];

    if (file.size === 0) {
      throw new AppError(
        "INVALID_FILE_TYPE",
        400,
        "Arquivo vazio ou inválido. Envie imagens JPG, PNG ou WebP.",
      );
    }

    if (file.size > maxFileSizeBytes) {
      throw new AppError(
        "FILE_TOO_LARGE",
        413,
        `Cada imagem deve ter no máximo ${maxFileLabel}.`,
      );
    }

    if (totalBytes + file.size > maxTotalPayloadBytes) {
      throw new AppError(
        "PAYLOAD_TOO_LARGE",
        413,
        `O tamanho total das imagens excede o limite de ${maxTotalLabel}.`,
      );
    }

    if (file.type && !isAllowedMimeType(file.type)) {
      throw new AppError(
        "INVALID_FILE_TYPE",
        400,
        "Formato não suportado. Envie imagens JPG, PNG ou WebP.",
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());

    if (bytes.byteLength === 0) {
      throw new AppError(
        "INVALID_FILE_TYPE",
        400,
        "Arquivo vazio ou inválido. Envie imagens JPG, PNG ou WebP.",
      );
    }

    if (bytes.byteLength > maxFileSizeBytes) {
      throw new AppError(
        "FILE_TOO_LARGE",
        413,
        `Cada imagem deve ter no máximo ${maxFileLabel}.`,
      );
    }

    totalBytes += bytes.byteLength;
    if (totalBytes > maxTotalPayloadBytes) {
      throw new AppError(
        "PAYLOAD_TOO_LARGE",
        413,
        `O tamanho total das imagens excede o limite de ${maxTotalLabel}.`,
      );
    }

    const detectedMime = detectImageMimeFromMagicBytes(bytes);
    if (!detectedMime) {
      throw new AppError(
        "INVALID_FILE_TYPE",
        400,
        "Formato não suportado. Envie imagens JPG, PNG ou WebP.",
      );
    }

    validated.push({
      fileName: sanitizeUploadedFileName(file.name, index),
      mimeType: detectedMime,
      sizeBytes: bytes.byteLength,
      bytes,
    });
  }

  return validated;
}

export function normalizePageNumber(
  raw: FormDataEntryValue | string | number | null | undefined,
): number {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw >= 1
      ? Math.min(raw, MAX_PAGE_NUMBER)
      : 1;
  }

  if (typeof raw !== "string") {
    return 1;
  }

  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isInteger(parsed) && parsed >= 1
    ? Math.min(parsed, MAX_PAGE_NUMBER)
    : 1;
}

export interface RawRefineFormDataInput {
  file: File;
  markdown: string;
  locale: TranscriptionLocale;
  pageNumber: number;
}

export function extractRefineInputFromFormData(
  formData: FormData,
): RawRefineFormDataInput {
  const seenCounts = new Map<string, number>();

  for (const [key, value] of formData.entries()) {
    if (!ALLOWED_REFINE_FORM_KEYS.has(key)) {
      throw new AppError(
        "INVALID_INPUT",
        400,
        "Campos inesperados na requisição de revisão contextual.",
      );
    }

    const nextCount = (seenCounts.get(key) ?? 0) + 1;
    if (nextCount > 1) {
      throw new AppError(
        "INVALID_INPUT",
        400,
        "Campos duplicados na requisição de revisão contextual.",
      );
    }
    seenCounts.set(key, nextCount);

    if (
      (key === "locale" || key === "pageNumber") &&
      (typeof value !== "string" || value.length > MAX_SHORT_FIELD_LENGTH)
    ) {
      throw new AppError(
        "INVALID_INPUT",
        400,
        "Parâmetros auxiliares inválidos para revisão contextual.",
      );
    }
  }

  const imageEntry = formData.get("image");
  if (imageEntry === null) {
    throw new AppError(
      "MISSING_FILES",
      400,
      "Envie a imagem da página para revisão contextual.",
    );
  }

  if (!(imageEntry instanceof File)) {
    throw new AppError(
      "INVALID_FILE_TYPE",
      400,
      "Formato não suportado. Envie uma imagem JPG, PNG ou WebP.",
    );
  }

  const markdownEntry = formData.get("markdown");
  if (typeof markdownEntry !== "string") {
    throw new AppError(
      "INVALID_INPUT",
      400,
      "Envie o Markdown atual da página para revisão contextual.",
    );
  }

  return {
    file: imageEntry,
    markdown: markdownEntry,
    locale: normalizeLocale(formData.get("locale")),
    pageNumber: normalizePageNumber(formData.get("pageNumber")),
  };
}

export interface ValidatedRefineInput {
  image: ValidatedImageInput;
  markdown: string;
}

export async function validateRefineInput(params: {
  file: File | null | undefined;
  markdown: string;
  limits?: UploadLimits;
}): Promise<ValidatedRefineInput> {
  const { file, markdown, limits = DEFAULT_LOCAL_UPLOAD_LIMITS } = params;

  if (!file) {
    throw new AppError(
      "MISSING_FILES",
      400,
      "Envie a imagem da página para revisão contextual.",
    );
  }

  if (typeof markdown !== "string") {
    throw new AppError(
      "INVALID_INPUT",
      400,
      "Envie o Markdown atual da página para revisão contextual.",
    );
  }

  if (markdown.length > MAX_REFINE_MARKDOWN_CHARS) {
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      413,
      `O Markdown da página excede o limite de ${MAX_REFINE_MARKDOWN_CHARS.toLocaleString("pt-BR")} caracteres.`,
    );
  }

  const trimmedMarkdown = markdown.trim();
  if (trimmedMarkdown.length === 0) {
    throw new AppError(
      "INVALID_INPUT",
      400,
      "O Markdown da página está vazio. Adicione texto antes de revisar com IA.",
    );
  }

  const [image] = await validateImageFiles([file], limits);

  return {
    image,
    markdown: trimmedMarkdown,
  };
}
