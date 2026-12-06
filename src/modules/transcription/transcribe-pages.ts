import type { UploadLimits } from "@/shared/public-demo";
import {
  buildTranscriptionPrompt,
  combinePageMarkdowns,
  parseTranscriptionOutput,
} from "./prompt";
import {
  TRANSCRIPTION_TIMEOUT_MS,
  type TranscribeResponse,
  type TranscriptionLocale,
  type TranscriptionProvider,
  type ValidatedImageInput,
} from "./types";
import { validateImageFiles } from "./validation";

export interface TranscribePagesParams {
  files: readonly File[];
  locale: TranscriptionLocale;
  provider: TranscriptionProvider;
  limits?: UploadLimits;
  validatedImages?: readonly ValidatedImageInput[];
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function transcribePages(
  params: TranscribePagesParams,
): Promise<TranscribeResponse> {
  const {
    files,
    locale,
    provider,
    limits,
    validatedImages: prevalidatedImages,
    timeoutMs = TRANSCRIPTION_TIMEOUT_MS,
    signal,
  } = params;

  const validatedImages =
    prevalidatedImages ?? (await validateImageFiles(files, limits));
  const prompt = buildTranscriptionPrompt({
    pageCount: validatedImages.length,
    locale,
  });

  const { model, rawText } = await provider.transcribe({
    images: validatedImages,
    prompt,
    timeoutMs,
    signal,
  });

  const pages = parseTranscriptionOutput(
    rawText,
    validatedImages.map((image) => image.fileName),
  );

  return {
    model,
    pages,
    combinedMarkdown: combinePageMarkdowns(pages),
  };
}
