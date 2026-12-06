import { NextResponse } from "next/server";
import { createGeminiRefinementProvider } from "@/infra/gemini-client";
import { getPublicDemoServerConfig } from "@/infra/public-demo-config";
import {
  enforcePublicDemoGuard,
  precheckPublicDemoRequest,
} from "@/infra/public-demo-guard";
import { refinePage } from "@/modules/transcription/refine-page";
import {
  extractRefineInputFromFormData,
  readBoundedMultipartFormData,
  validateRefineInput,
} from "@/modules/transcription/validation";
import { AppError, isAppError, toErrorResponseBody } from "@/shared/errors";
import { formatPayloadLimitMb } from "@/shared/public-demo";

const MULTIPART_OVERHEAD_MARGIN_BYTES = 128_000;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    if (request.signal.aborted) {
      throw new AppError(
        "REQUEST_ABORTED",
        499,
        "Requisição cancelada pelo cliente.",
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      throw new AppError(
        "INVALID_FILE_TYPE",
        400,
        "Envie a imagem e o Markdown usando multipart/form-data.",
      );
    }

    const demoConfig = getPublicDemoServerConfig();
    precheckPublicDemoRequest({ request, config: demoConfig });

    const formData = await readBoundedMultipartFormData({
      request,
      maxBytes:
        demoConfig.limits.maxTotalPayloadBytes +
        MULTIPART_OVERHEAD_MARGIN_BYTES,
      payloadTooLargeMessage: `O tamanho total da requisição excede o limite de ${formatPayloadLimitMb(demoConfig.limits.maxTotalPayloadBytes)}.`,
      parseErrorMessage:
        "Não foi possível ler os dados enviados para revisão.",
    });

    const { file, markdown, locale, pageNumber } =
      extractRefineInputFromFormData(formData);

    // Valida entrada antes da guarda pública para não consumir cota em erro 400/413.
    const validatedInput = await validateRefineInput({
      file,
      markdown,
      limits: demoConfig.limits,
    });

    const { apiKeyOverride } = await enforcePublicDemoGuard({
      request,
      scope: "refine",
      config: demoConfig,
    });

    const provider = createGeminiRefinementProvider(process.env, {
      apiKeyOverride,
    });

    const result = await refinePage({
      file,
      markdown,
      locale,
      pageNumber,
      provider,
      limits: demoConfig.limits,
      validatedInput,
      signal: request.signal,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (isAppError(error)) {
      const headers = new Headers();
      if (
        error.status === 429 &&
        typeof error.details?.retryAfterSeconds === "number" &&
        error.details.retryAfterSeconds > 0
      ) {
        headers.set(
          "Retry-After",
          String(Math.ceil(error.details.retryAfterSeconds)),
        );
      }

      return NextResponse.json(toErrorResponseBody(error), {
        status: error.status,
        headers,
      });
    }

    const fallback = new AppError(
      "UPSTREAM_ERROR",
      502,
      "Ocorreu um erro inesperado ao processar a revisão contextual.",
    );

    return NextResponse.json(toErrorResponseBody(fallback), {
      status: fallback.status,
    });
  }
}
