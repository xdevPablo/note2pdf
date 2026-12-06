import { AppError } from "@/shared/errors";

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const DEFAULT_TURNSTILE_TIMEOUT_MS = 5_000;
const MAX_TURNSTILE_TOKEN_LENGTH = 2_048;

interface TurnstileVerifyPayload {
  success?: unknown;
  hostname?: unknown;
  "error-codes"?: unknown;
}

export async function verifyTurnstileToken(params: {
  token: string | null | undefined;
  secretKey: string;
  remoteIp?: string;
  allowedHostnames?: readonly string[];
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<void> {
  const {
    token,
    secretKey,
    remoteIp,
    allowedHostnames = [],
    signal,
    fetchImpl = fetch,
    timeoutMs = DEFAULT_TURNSTILE_TIMEOUT_MS,
  } = params;

  if (signal?.aborted) {
    throw new AppError(
      "REQUEST_ABORTED",
      499,
      "Requisição cancelada pelo cliente.",
    );
  }

  const trimmedToken = token?.trim() ?? "";
  if (
    trimmedToken.length === 0 ||
    trimmedToken.length > MAX_TURNSTILE_TOKEN_LENGTH
  ) {
    throw new AppError(
      "TURNSTILE_FAILED",
      403,
      "Verificação anti-bot obrigatória. Aguarde um instante e tente novamente.",
    );
  }

  const body = new URLSearchParams();
  body.set("secret", secretKey);
  body.set("response", trimmedToken);
  if (remoteIp && remoteIp !== "unknown") {
    body.set("remoteip", remoteIp);
  }

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal
    ? AbortSignal.any([timeoutSignal, signal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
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
      "UPSTREAM_ERROR",
      502,
      "Não foi possível validar a verificação anti-bot. Tente novamente.",
      { cause: error },
    );
  }

  if (!response.ok) {
    throw new AppError(
      "UPSTREAM_ERROR",
      502,
      "Não foi possível validar a verificação anti-bot. Tente novamente.",
    );
  }

  let payload: TurnstileVerifyPayload;
  try {
    const raw: unknown = await response.json();
    if (typeof raw !== "object" || raw === null) {
      throw new Error("Invalid Turnstile payload");
    }
    payload = raw as TurnstileVerifyPayload;
  } catch (error) {
    throw new AppError(
      "UPSTREAM_ERROR",
      502,
      "Resposta inválida da verificação anti-bot. Tente novamente.",
      { cause: error },
    );
  }

  if (payload.success !== true) {
    const errorCodes = Array.isArray(payload["error-codes"])
      ? payload["error-codes"].filter(
          (code): code is string => typeof code === "string",
        )
      : [];

    const isExpiredOrDuplicate = errorCodes.includes("timeout-or-duplicate");
    throw new AppError(
      "TURNSTILE_FAILED",
      403,
      isExpiredOrDuplicate
        ? "A verificação anti-bot expirou ou já foi utilizada. Tente novamente."
        : "Verificação anti-bot não aprovada. Tente novamente.",
    );
  }

  if (allowedHostnames.length > 0) {
    const normalizedAllowed = allowedHostnames.map((host) =>
      host.trim().toLowerCase(),
    );
    const verifiedHostname =
      typeof payload.hostname === "string"
        ? payload.hostname.trim().toLowerCase()
        : "";

    if (!verifiedHostname || !normalizedAllowed.includes(verifiedHostname)) {
      throw new AppError(
        "TURNSTILE_FAILED",
        403,
        "Verificação anti-bot rejeitada para este domínio.",
      );
    }
  }
}
