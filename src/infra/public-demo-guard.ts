import { AppError } from "@/shared/errors";
import {
  BYOK_API_KEY_HEADER,
  TURNSTILE_TOKEN_HEADER,
} from "@/shared/public-demo";
import {
  getPublicDemoServerConfig,
  isCloudflareTurnstileTestKey,
  type PublicDemoServerConfig,
} from "./public-demo-config";
import {
  consumeDailyRateLimit,
  extractClientIp,
  type RateLimitScope,
} from "./rate-limiter";
import { verifyTurnstileToken } from "./turnstile-verifier";

const MIN_BYOK_KEY_LENGTH = 10;
const MAX_BYOK_KEY_LENGTH = 256;
const VALID_BYOK_KEY_REGEX = /^[\x21-\x7e]+$/;
const MAX_TURNSTILE_TOKEN_LENGTH = 2_048;

let warnedMissingRateLimitInDev = false;

export interface PublicDemoGuardResult {
  apiKeyOverride?: string;
  usingCustomApiKey: boolean;
}

export function extractValidatedCustomApiKey(
  rawHeader: string | null,
): string | undefined {
  if (rawHeader === null) {
    return undefined;
  }

  const trimmed = rawHeader.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  if (
    trimmed.length < MIN_BYOK_KEY_LENGTH ||
    trimmed.length > MAX_BYOK_KEY_LENGTH ||
    !VALID_BYOK_KEY_REGEX.test(trimmed)
  ) {
    throw new AppError(
      "INVALID_API_KEY",
      401,
      "A chave da API Gemini informada tem formato inválido. Verifique a chave ou remova-a.",
      { details: { keySource: "byok" } },
    );
  }

  return trimmed;
}

function assertPublicDemoServerReady(
  config: PublicDemoServerConfig,
  env: Record<string, string | undefined>,
): void {
  const isProduction = env.NODE_ENV === "production";
  const hasSiteKey = Boolean(config.turnstile.siteKey);
  const hasSecretKey = Boolean(config.turnstile.secretKey);

  if (hasSiteKey !== hasSecretKey) {
    throw new AppError(
      "RATE_LIMIT_UNAVAILABLE",
      503,
      "Configuração da verificação anti-bot incompleta no servidor.",
    );
  }

  if (isProduction) {
    if (!hasSiteKey || !hasSecretKey) {
      throw new AppError(
        "RATE_LIMIT_UNAVAILABLE",
        503,
        "Verificação anti-bot da demo pública não está configurada no servidor.",
      );
    }

    if (
      isCloudflareTurnstileTestKey(config.turnstile.siteKey) ||
      isCloudflareTurnstileTestKey(config.turnstile.secretKey)
    ) {
      throw new AppError(
        "RATE_LIMIT_UNAVAILABLE",
        503,
        "Configuração da verificação anti-bot inválida para produção.",
      );
    }

    if (
      !config.rateLimit.enabled ||
      !config.rateLimit.restUrl ||
      !config.rateLimit.restToken
    ) {
      throw new AppError(
        "RATE_LIMIT_UNAVAILABLE",
        503,
        "Serviço de controle de cota da demo pública não está configurado no servidor.",
      );
    }
  }
}

/**
 * Pré-checagem síncrona na borda (antes de ler/parsear o corpo multipart):
 * falha fechado em configuração incompleta de produção, valida formato de BYOK
 * e exige presença/tamanho de `x-turnstile-token` sem chamar `siteverify`
 * (evitando queimar token single-use caso a validação do payload retorne 400/413).
 */
export function precheckPublicDemoRequest(params: {
  request: Request;
  config?: PublicDemoServerConfig;
  env?: Record<string, string | undefined>;
}): void {
  const env = params.env ?? process.env;
  const config = params.config ?? getPublicDemoServerConfig(env);

  if (!config.enabled) {
    return;
  }

  assertPublicDemoServerReady(config, env);
  extractValidatedCustomApiKey(params.request.headers.get(BYOK_API_KEY_HEADER));

  if (config.turnstile.enabled && config.turnstile.secretKey) {
    const token =
      params.request.headers.get(TURNSTILE_TOKEN_HEADER)?.trim() ?? "";
    if (token.length === 0 || token.length > MAX_TURNSTILE_TOKEN_LENGTH) {
      throw new AppError(
        "TURNSTILE_FAILED",
        403,
        "Verificação anti-bot obrigatória. Aguarde um instante e tente novamente.",
      );
    }
  }
}

export async function enforcePublicDemoGuard(params: {
  request: Request;
  scope: RateLimitScope;
  config?: PublicDemoServerConfig;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<PublicDemoGuardResult> {
  const env = params.env ?? process.env;
  const config = params.config ?? getPublicDemoServerConfig(env);

  if (!config.enabled) {
    return {
      apiKeyOverride: undefined,
      usingCustomApiKey: false,
    };
  }

  assertPublicDemoServerReady(config, env);

  const clientIp = extractClientIp(params.request.headers, env);
  const apiKeyOverride = extractValidatedCustomApiKey(
    params.request.headers.get(BYOK_API_KEY_HEADER),
  );
  const usingCustomApiKey = Boolean(apiKeyOverride);

  if (config.turnstile.enabled && config.turnstile.secretKey) {
    await verifyTurnstileToken({
      token: params.request.headers.get(TURNSTILE_TOKEN_HEADER),
      secretKey: config.turnstile.secretKey,
      remoteIp: clientIp,
      allowedHostnames: config.turnstile.allowedHostnames,
      signal: params.request.signal,
      fetchImpl: params.fetchImpl,
    });
  }

  if (
    config.rateLimit.enabled &&
    config.rateLimit.restUrl &&
    config.rateLimit.restToken
  ) {
    const limit = usingCustomApiKey
      ? config.rateLimit.maxByokPerDay
      : params.scope === "transcribe"
        ? config.rateLimit.maxTranscribesPerDay
        : config.rateLimit.maxRefinesPerDay;

    await consumeDailyRateLimit({
      scope: params.scope,
      clientIp,
      restUrl: config.rateLimit.restUrl,
      restToken: config.rateLimit.restToken,
      limit,
      windowSeconds: config.rateLimit.windowSeconds,
      keySource: usingCustomApiKey ? "byok" : "shared",
      signal: params.request.signal,
      fetchImpl: params.fetchImpl,
    });
  } else if (!warnedMissingRateLimitInDev) {
    warnedMissingRateLimitInDev = true;
    console.warn(
      "[note2pdf] PUBLIC_DEMO_MODE=true sem credenciais Upstash/KV fora de produção; rate limit diário por IP desativado neste ambiente.",
    );
  }

  return {
    apiKeyOverride,
    usingCustomApiKey,
  };
}
