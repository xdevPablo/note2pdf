import type { UploadLimits } from "@/shared/public-demo";
import { buildRefinementPrompt, parseRefinementOutput } from "./refine-prompt";
import {
  TRANSCRIPTION_TIMEOUT_MS,
  type RefinePageResponse,
  type RefinementProvider,
  type TranscriptionLocale,
} from "./types";
import {
  validateRefineInput,
  type ValidatedRefineInput,
} from "./validation";

export interface RefinePageParams {
  file: File | null | undefined;
  markdown: string;
  locale: TranscriptionLocale;
  pageNumber?: number;
  provider: RefinementProvider;
  limits?: UploadLimits;
  validatedInput?: ValidatedRefineInput;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function refinePage(
  params: RefinePageParams,
): Promise<RefinePageResponse> {
  const {
    file,
    markdown,
    locale,
    pageNumber = 1,
    provider,
    limits,
    validatedInput: prevalidatedInput,
    timeoutMs = TRANSCRIPTION_TIMEOUT_MS,
    signal,
  } = params;

  const validated =
    prevalidatedInput ?? (await validateRefineInput({ file, markdown, limits }));
  const prompt = buildRefinementPrompt({
    markdown: validated.markdown,
    locale,
    pageNumber,
  });

  const { model, rawText } = await provider.refine({
    image: validated.image,
    prompt,
    timeoutMs,
    signal,
  });

  const parsed = parseRefinementOutput(rawText, locale);

  return {
    model,
    ...parsed,
  };
}
