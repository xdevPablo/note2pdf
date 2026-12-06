export const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export const SUPPORTED_LOCALES = ["pt-BR", "en"] as const;

export type TranscriptionLocale = (typeof SUPPORTED_LOCALES)[number];

export const MAX_FILES_PER_REQUEST = 10;
export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024;
export const MAX_TOTAL_PAYLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_REFINE_MARKDOWN_CHARS = 30_000;
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
export const TRANSCRIPTION_TIMEOUT_MS = 45_000;

export interface ValidatedImageInput {
  fileName: string;
  mimeType: AllowedMimeType;
  sizeBytes: number;
  bytes: Uint8Array;
}

export interface TranscribedPage {
  pageNumber: number;
  fileName: string;
  markdown: string;
  illegibleCount: number;
}

export interface TranscribeResponse {
  model: string;
  pages: TranscribedPage[];
  combinedMarkdown: string;
}

export interface TranscriptionProvider {
  transcribe(params: {
    images: readonly ValidatedImageInput[];
    prompt: string;
    timeoutMs: number;
    signal?: AbortSignal;
  }): Promise<{ model: string; rawText: string }>;
}

export type InferenceConfidence = "high" | "medium" | "low";

export interface RefinementInference {
  inferredText: string;
  context: string;
  reason: string;
  confidence: InferenceConfidence;
}

export interface RefinePageResponse {
  model: string;
  markdown: string;
  illegibleCount: number;
  inferences: RefinementInference[];
  structureChanges: string[];
  summary: string;
}

export interface RefinementProvider {
  refine(params: {
    image: ValidatedImageInput;
    prompt: string;
    timeoutMs: number;
    signal?: AbortSignal;
  }): Promise<{ model: string; rawText: string }>;
}
