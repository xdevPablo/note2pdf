import {
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_REQUEST,
  MAX_TOTAL_PAYLOAD_BYTES,
} from "@/modules/transcription/types";

export const LOCAL_MAX_FILES_PER_REQUEST = MAX_FILES_PER_REQUEST;
export const LOCAL_MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_BYTES;
export const LOCAL_MAX_TOTAL_PAYLOAD_BYTES = MAX_TOTAL_PAYLOAD_BYTES;

// 4_000_000 bytes (~3,81 MiB) mantém folga confortável abaixo do limite ~4,5 MB
// de funções serverless da Vercel somado ao overhead do multipart/form-data.
export const PUBLIC_DEMO_MAX_FILES_PER_REQUEST = 3;
export const PUBLIC_DEMO_MAX_TOTAL_PAYLOAD_BYTES = 4_000_000;
export const PUBLIC_DEMO_MAX_FILE_SIZE_BYTES = 4_000_000;

export const PUBLIC_DEMO_DEFAULT_TRANSCRIBES_PER_DAY = 3;
export const PUBLIC_DEMO_DEFAULT_REFINES_PER_DAY = 3;
export const PUBLIC_DEMO_RATE_LIMIT_WINDOW_SECONDS = 86_400;

export const BYOK_API_KEY_HEADER = "x-gemini-api-key";
export const TURNSTILE_TOKEN_HEADER = "x-turnstile-token";

export interface UploadLimits {
  maxFilesPerRequest: number;
  maxFileSizeBytes: number;
  maxTotalPayloadBytes: number;
}

export const DEFAULT_LOCAL_UPLOAD_LIMITS: UploadLimits = {
  maxFilesPerRequest: LOCAL_MAX_FILES_PER_REQUEST,
  maxFileSizeBytes: LOCAL_MAX_FILE_SIZE_BYTES,
  maxTotalPayloadBytes: LOCAL_MAX_TOTAL_PAYLOAD_BYTES,
};

export const PUBLIC_DEMO_UPLOAD_LIMITS: UploadLimits = {
  maxFilesPerRequest: PUBLIC_DEMO_MAX_FILES_PER_REQUEST,
  maxFileSizeBytes: PUBLIC_DEMO_MAX_FILE_SIZE_BYTES,
  maxTotalPayloadBytes: PUBLIC_DEMO_MAX_TOTAL_PAYLOAD_BYTES,
};

export interface PublicDemoClientConfig {
  enabled: boolean;
  maxFilesPerRequest: number;
  maxFileSizeBytes: number;
  maxTotalPayloadBytes: number;
  turnstileSiteKey: string | null;
  githubRepoUrl: string | null;
  dailyTranscribeLimit: number | null;
  dailyRefineLimit: number | null;
}

export const DEFAULT_LOCAL_CLIENT_CONFIG: PublicDemoClientConfig = {
  enabled: false,
  maxFilesPerRequest: LOCAL_MAX_FILES_PER_REQUEST,
  maxFileSizeBytes: LOCAL_MAX_FILE_SIZE_BYTES,
  maxTotalPayloadBytes: LOCAL_MAX_TOTAL_PAYLOAD_BYTES,
  turnstileSiteKey: null,
  githubRepoUrl: null,
  dailyTranscribeLimit: null,
  dailyRefineLimit: null,
};

export function formatPayloadLimitMb(bytes: number): string {
  const mib = bytes / (1024 * 1024);
  if (Math.abs(mib - Math.round(mib)) < 0.005) {
    return `${Math.round(mib)} MB`;
  }
  return `${mib.toFixed(1).replace(".", ",")} MB`;
}

export function sanitizeExternalHttpUrl(
  raw: string | undefined | null,
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
