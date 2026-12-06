import { ApiError, GoogleGenAI } from "@google/genai";
import {
  DEFAULT_GEMINI_MODEL,
  type RefinementProvider,
  type TranscriptionProvider,
  type ValidatedImageInput,
} from "@/modules/transcription/types";
import { AppError, isAppError } from "@/shared/errors";

export interface GeminiConfig {
  apiKey: string;
  model: string;
}

export type GeminiOperationContext = "transcribe" | "refine";

type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

const TRANSCRIPTION_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    pages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pageNumber: { type: "integer" },
          markdown: { type: "string" },
        },
        required: ["pageNumber", "markdown"],
      },
    },
  },
  required: ["pages"],
} as const;

const REFINE_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    markdown: { type: "string" },
    inferences: {
      type: "array",
      items: {
        type: "object",
        properties: {
          inferredText: { type: "string" },
          context: { type: "string" },
          reason: { type: "string" },
          confidence: {
            type: "string",
            enum: ["high", "medium", "low"],
          },
        },
        required: ["inferredText", "context", "reason", "confidence"],
      },
    },
    structureChanges: {
      type: "array",
      items: { type: "string" },
    },
    summary: { type: "string" },
  },
  required: ["markdown", "inferences", "structureChanges", "summary"],
} as const;

export interface GeminiProviderOptions {
  apiKeyOverride?: string;
}

export function resolveGeminiConfig(
  env: Record<string, string | undefined> = process.env,
  apiKeyOverride?: string,
): GeminiConfig {
  const customKey = apiKeyOverride?.trim();
  const apiKey = customKey || env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      "MISSING_API_KEY",
      500,
      "Serviço de IA temporariamente indisponível por configuração do servidor.",
    );
  }

  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  return { apiKey, model };
}

function extractStatusCode(error: unknown): number | undefined {
  if (error instanceof ApiError) {
    return error.status;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof (error as { status: unknown }).status === "number"
  ) {
    return (error as { status: number }).status;
  }

  return undefined;
}

const EXPLICIT_INVALID_API_KEY_REGEX =
  /API_KEY_INVALID|API key not valid|invalid api key|API_KEY_SERVICE_BLOCKED|API_KEY_HTTP_REFERRER_BLOCKED|API_KEY_IP_ADDRESS_BLOCKED/i;

function isExplicitInvalidApiKeyError(
  message: string,
  status: number | undefined,
): boolean {
  if (status === 401) {
    return true;
  }

  if (status === 400) {
    return EXPLICIT_INVALID_API_KEY_REGEX.test(message);
  }

  if (status === 403) {
    return (
      EXPLICIT_INVALID_API_KEY_REGEX.test(message) ||
      /UNAUTHENTICATED|PERMISSION_DENIED/i.test(message)
    );
  }

  return EXPLICIT_INVALID_API_KEY_REGEX.test(message);
}

export function mapGeminiError(
  error: unknown,
  context: GeminiOperationContext = "transcribe",
  options?: {
    clientAborted?: boolean;
    timedOut?: boolean;
    usingCustomApiKey?: boolean;
  },
): AppError {
  if (isAppError(error)) {
    return error;
  }

  const safeCause = options?.usingCustomApiKey ? undefined : error;

  if (options?.clientAborted) {
    return new AppError(
      "REQUEST_ABORTED",
      499,
      "Requisição cancelada pelo cliente.",
      safeCause ? { cause: safeCause } : undefined,
    );
  }

  const errorName =
    error instanceof Error || error instanceof DOMException ? error.name : "";
  const status = extractStatusCode(error);

  if (
    options?.timedOut ||
    errorName === "TimeoutError" ||
    errorName === "AbortError" ||
    status === 408 ||
    status === 504
  ) {
    return new AppError(
      "UPSTREAM_TIMEOUT",
      504,
      context === "refine"
        ? "A revisão contextual excedeu o tempo limite. Tente novamente."
        : "A transcrição excedeu o tempo limite. Tente novamente ou envie menos páginas.",
      safeCause ? { cause: safeCause } : undefined,
    );
  }

  const message = error instanceof Error ? error.message : "";

  if (
    options?.usingCustomApiKey &&
    isExplicitInvalidApiKeyError(message, status)
  ) {
    return new AppError(
      "INVALID_API_KEY",
      401,
      "A chave da API Gemini informada foi recusada pelo Google AI Studio. Verifique a chave ou remova-a.",
      { details: { keySource: "byok" } },
    );
  }

  if (
    status === 429 ||
    message.includes("RESOURCE_EXHAUSTED") ||
    message.includes("429")
  ) {
    const keySource = options?.usingCustomApiKey ? "byok" : "shared";
    return new AppError(
      "RATE_LIMITED",
      429,
      keySource === "byok"
        ? "A chave da API Gemini informada atingiu o limite temporário (429). Aguarde alguns instantes ou troque a chave."
        : "Limite temporário da API Gemini atingido. Aguarde alguns instantes e tente novamente.",
      {
        ...(safeCause ? { cause: safeCause } : {}),
        details: { keySource },
      },
    );
  }

  return new AppError(
    "UPSTREAM_ERROR",
    502,
    context === "refine"
      ? "Falha ao comunicar com o serviço de revisão com IA. Tente novamente."
      : "Falha ao comunicar com o serviço de transcrição. Tente novamente.",
    safeCause ? { cause: safeCause } : undefined,
  );
}

function buildTranscriptionParts(
  prompt: string,
  images: readonly ValidatedImageInput[],
): GeminiContentPart[] {
  const parts: GeminiContentPart[] = [{ text: prompt }];

  images.forEach((image, index) => {
    parts.push({
      text: `Página ${index + 1}:`,
    });
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: Buffer.from(image.bytes).toString("base64"),
      },
    });
  });

  return parts;
}

function buildRefinementParts(
  prompt: string,
  image: ValidatedImageInput,
): GeminiContentPart[] {
  return [
    { text: prompt },
    {
      inlineData: {
        mimeType: image.mimeType,
        data: Buffer.from(image.bytes).toString("base64"),
      },
    },
  ];
}

async function generateStructuredJson(params: {
  env: Record<string, string | undefined>;
  apiKeyOverride?: string;
  parts: GeminiContentPart[];
  responseJsonSchema: Record<string, unknown>;
  temperature: number;
  timeoutMs: number;
  signal?: AbortSignal;
  context: GeminiOperationContext;
}): Promise<{ model: string; rawText: string }> {
  const {
    env,
    apiKeyOverride,
    parts,
    responseJsonSchema,
    temperature,
    timeoutMs,
    signal,
    context,
  } = params;

  const usingCustomApiKey = Boolean(apiKeyOverride?.trim());

  if (signal?.aborted) {
    throw mapGeminiError(
      signal.reason ?? new DOMException("Aborted", "AbortError"),
      context,
      { clientAborted: true, usingCustomApiKey },
    );
  }

  const { apiKey, model } = resolveGeminiConfig(env, apiKeyOverride);
  const ai = new GoogleGenAI({ apiKey });
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const abortSignal = signal
    ? AbortSignal.any([timeoutSignal, signal])
    : timeoutSignal;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts,
        },
      ],
      config: {
        temperature,
        responseMimeType: "application/json",
        responseJsonSchema,
        abortSignal,
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new AppError(
        "UPSTREAM_ERROR",
        502,
        "A IA retornou uma resposta vazia. Tente novamente.",
      );
    }

    return { model, rawText };
  } catch (error) {
    const clientAborted = Boolean(signal?.aborted && !timeoutSignal.aborted);
    throw mapGeminiError(error, context, {
      clientAborted,
      timedOut: timeoutSignal.aborted,
      usingCustomApiKey,
    });
  }
}

export function createGeminiTranscriptionProvider(
  env: Record<string, string | undefined> = process.env,
  options?: GeminiProviderOptions,
): TranscriptionProvider {
  return {
    async transcribe({ images, prompt, timeoutMs, signal }) {
      return generateStructuredJson({
        env,
        apiKeyOverride: options?.apiKeyOverride,
        parts: buildTranscriptionParts(prompt, images),
        responseJsonSchema: TRANSCRIPTION_RESPONSE_SCHEMA,
        temperature: 0.1,
        timeoutMs,
        signal,
        context: "transcribe",
      });
    },
  };
}

export function createGeminiRefinementProvider(
  env: Record<string, string | undefined> = process.env,
  options?: GeminiProviderOptions,
): RefinementProvider {
  return {
    async refine({ image, prompt, timeoutMs, signal }) {
      return generateStructuredJson({
        env,
        apiKeyOverride: options?.apiKeyOverride,
        parts: buildRefinementParts(prompt, image),
        responseJsonSchema: REFINE_RESPONSE_SCHEMA,
        temperature: 0.2,
        timeoutMs,
        signal,
        context: "refine",
      });
    },
  };
}
