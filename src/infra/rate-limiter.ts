import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { AppError, isAppError } from "@/shared/errors";

export type RateLimitScope = "transcribe" | "refine";
export type RateLimitKeySource = "shared" | "byok";

export interface RateLimitResult {
  allowed: boolean;
  current: number;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

const DEFAULT_UPSTASH_TIMEOUT_MS = 4_000;

const ATOMIC_RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`.trim();

function parseValidIpEntry(entry: string): string | null {
  const trimmed = entry.trim();
  if (!trimmed) {
    return null;
  }

  // Remove colchetes e porta em IPv6 ([2001:db8::1]:443) ou porta em IPv4 (203.0.113.10:54321).
  const ipv6WithBrackets = trimmed.match(/^\[([^\]]+)\](?::\d+)?$/);
  const ipv4WithPort = trimmed.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  const cleaned = ipv6WithBrackets
    ? ipv6WithBrackets[1]
    : ipv4WithPort
      ? ipv4WithPort[1]
      : trimmed;

  if (isIP(cleaned) === 0) {
    return null;
  }

  return cleaned.toLowerCase();
}

function normalizeIpCandidate(
  raw: string | null,
  strategy: "first" | "last" = "first",
): string | null {
  if (!raw) {
    return null;
  }

  const entries = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) {
    return null;
  }

  const selected =
    strategy === "last" ? entries[entries.length - 1] : entries[0];
  return parseValidIpEntry(selected);
}

export function extractClientIp(
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
): string {
  const isVercelRuntime =
    env.VERCEL?.trim() === "1" || Boolean(env.VERCEL_ENV?.trim());

  if (isVercelRuntime) {
    return (
      normalizeIpCandidate(headers.get("x-vercel-forwarded-for"), "first") ??
      normalizeIpCandidate(headers.get("x-real-ip"), "first") ??
      normalizeIpCandidate(headers.get("x-forwarded-for"), "first") ??
      "unknown"
    );
  }

  return (
    normalizeIpCandidate(headers.get("x-real-ip"), "first") ??
    normalizeIpCandidate(headers.get("x-forwarded-for"), "last") ??
    "unknown"
  );
}

export function hashClientIp(ip: string): string {
  return createHash("sha256")
    .update(`note2pdf:ip:${ip}`)
    .digest("hex")
    .slice(0, 32);
}

export function formatRetryAfterPtBr(retryAfterSeconds: number): string {
  const safeSeconds = Math.max(60, Math.round(retryAfterSeconds));
  const totalMinutes = Math.ceil(safeSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours >= 1 && minutes > 0) {
    return `${hours}h ${minutes}min`;
  }
  if (hours >= 1) {
    return `${hours}h`;
  }
  return `${totalMinutes} ${totalMinutes === 1 ? "minuto" : "minutos"}`;
}

function buildDailyLimitMessage(
  scope: RateLimitScope,
  limit: number,
  retryAfterSeconds: number,
  keySource: RateLimitKeySource = "shared",
): string {
  const waitLabel = formatRetryAfterPtBr(retryAfterSeconds);

  if (keySource === "byok") {
    const scopeLabel =
      scope === "transcribe" ? "transcrição" : "revisão com IA";
    return `Limite diário de proteção da demo pública atingido para chave própria (${limit} ${limit === 1 ? "requisição" : "requisições"} de ${scopeLabel} a cada 24h por IP). Tente novamente em ${waitLabel} ou rode o Note2PDF localmente sem limites.`;
  }

  const actionLabel =
    scope === "transcribe"
      ? `${limit} ${limit === 1 ? "transcrição" : "transcrições"}`
      : `${limit} ${limit === 1 ? "revisão com IA" : "revisões com IA"}`;

  return `Limite diário da demo gratuita atingido (${actionLabel} a cada 24h por IP). Tente novamente em ${waitLabel}, explore o exemplo pronto ou use sua própria chave da API Gemini.`;
}

function parseUpstashEvalResult(
  payload: unknown,
  fallbackWindowSeconds: number,
): { current: number; ttl: number } | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const candidate = payload as { result?: unknown; error?: unknown };
  if (typeof candidate.error === "string" && candidate.error.length > 0) {
    return null;
  }

  if (!Array.isArray(candidate.result) || candidate.result.length < 2) {
    return null;
  }

  const current = Number(candidate.result[0]);
  const rawTtl = Number(candidate.result[1]);
  if (!Number.isFinite(current) || current < 1) {
    return null;
  }

  const ttl =
    Number.isFinite(rawTtl) && rawTtl >= 0
      ? Math.max(1, Math.ceil(rawTtl))
      : fallbackWindowSeconds;

  return { current: Math.floor(current), ttl };
}

export async function consumeDailyRateLimit(params: {
  scope: RateLimitScope;
  clientIp: string;
  restUrl: string;
  restToken: string;
  limit: number;
  windowSeconds: number;
  keySource?: RateLimitKeySource;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<RateLimitResult> {
  const {
    scope,
    clientIp,
    restUrl,
    restToken,
    limit,
    windowSeconds,
    keySource = "shared",
    signal,
    fetchImpl = fetch,
    timeoutMs = DEFAULT_UPSTASH_TIMEOUT_MS,
  } = params;

  if (signal?.aborted) {
    throw new AppError(
      "REQUEST_ABORTED",
      499,
      "Requisição cancelada pelo cliente.",
    );
  }

  const ipHash = hashClientIp(clientIp);
  const redisKey =
    keySource === "byok"
      ? `note2pdf:rl:byok:${scope}:${ipHash}`
      : `note2pdf:rl:${scope}:${ipHash}`;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal
    ? AbortSignal.any([timeoutSignal, signal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetchImpl(restUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        "EVAL",
        ATOMIC_RATE_LIMIT_LUA,
        "1",
        redisKey,
        String(windowSeconds),
      ]),
      cache: "no-store",
      signal: requestSignal,
    });
  } catch (error) {
    if (signal?.aborted && !timeoutSignal.aborted) {
      throw new AppError(
        "REQUEST_ABORTED",
        499,
        "Requisição cancelada pelo cliente.",
        { cause: error },
      );
    }
    throw new AppError(
      "RATE_LIMIT_UNAVAILABLE",
      503,
      "Serviço de controle de cota temporariamente indisponível. Tente novamente em instantes.",
      { cause: error },
    );
  }

  if (!response.ok) {
    throw new AppError(
      "RATE_LIMIT_UNAVAILABLE",
      503,
      "Serviço de controle de cota temporariamente indisponível. Tente novamente em instantes.",
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    if (isAppError(error)) {
      throw error;
    }
    throw new AppError(
      "RATE_LIMIT_UNAVAILABLE",
      503,
      "Resposta inválida do serviço de controle de cota. Tente novamente em instantes.",
      { cause: error },
    );
  }

  const parsed = parseUpstashEvalResult(payload, windowSeconds);
  if (!parsed) {
    throw new AppError(
      "RATE_LIMIT_UNAVAILABLE",
      503,
      "Resposta inválida do serviço de controle de cota. Tente novamente em instantes.",
    );
  }

  const allowed = parsed.current <= limit;
  const remaining = Math.max(0, limit - parsed.current);
  const result: RateLimitResult = {
    allowed,
    current: parsed.current,
    limit,
    remaining,
    retryAfterSeconds: parsed.ttl,
  };

  if (!allowed) {
    throw new AppError(
      "DAILY_LIMIT_EXCEEDED",
      429,
      buildDailyLimitMessage(scope, limit, parsed.ttl, keySource),
      {
        details: {
          retryAfterSeconds: parsed.ttl,
          limit,
          scope,
          keySource,
        },
      },
    );
  }

  return result;
}
