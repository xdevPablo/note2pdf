import {
  DEFAULT_LOCAL_CLIENT_CONFIG,
  DEFAULT_LOCAL_UPLOAD_LIMITS,
  PUBLIC_DEMO_DEFAULT_REFINES_PER_DAY,
  PUBLIC_DEMO_DEFAULT_TRANSCRIBES_PER_DAY,
  PUBLIC_DEMO_RATE_LIMIT_WINDOW_SECONDS,
  PUBLIC_DEMO_UPLOAD_LIMITS,
  sanitizeExternalHttpUrl,
  type PublicDemoClientConfig,
  type UploadLimits,
} from "@/shared/public-demo";

export const PUBLIC_DEMO_DEFAULT_BYOK_PER_DAY = 30;

const CLOUDFLARE_TURNSTILE_TEST_KEY_REGEX = /^[123]x0{10,}[a-z0-9]*$/i;

export function isCloudflareTurnstileTestKey(
  value: string | null | undefined,
): boolean {
  if (!value) {
    return false;
  }
  return CLOUDFLARE_TURNSTILE_TEST_KEY_REGEX.test(value.trim());
}

export interface PublicDemoTurnstileConfig {
  enabled: boolean;
  siteKey: string | null;
  secretKey: string | null;
  allowedHostnames: string[];
}

export interface PublicDemoRateLimitConfig {
  enabled: boolean;
  restUrl: string | null;
  restToken: string | null;
  windowSeconds: number;
  maxTranscribesPerDay: number;
  maxRefinesPerDay: number;
  maxByokPerDay: number;
}

export interface PublicDemoServerConfig {
  enabled: boolean;
  limits: UploadLimits;
  turnstile: PublicDemoTurnstileConfig;
  rateLimit: PublicDemoRateLimitConfig;
  githubRepoUrl: string | null;
}

function parseBooleanEnv(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === "true";
}

function parsePositiveIntEnv(
  value: string | undefined,
  fallback: number,
): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : fallback;
}

function parseAllowedHostnames(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

function resolveUpstashCredentials(
  env: Record<string, string | undefined>,
): { restUrl: string | null; restToken: string | null } {
  const upstashUrl = sanitizeExternalHttpUrl(env.UPSTASH_REDIS_REST_URL);
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    return {
      restUrl: upstashUrl.replace(/\/+$/, ""),
      restToken: upstashToken,
    };
  }

  const kvUrl = sanitizeExternalHttpUrl(env.KV_REST_API_URL);
  const kvToken = env.KV_REST_API_TOKEN?.trim();
  if (kvUrl && kvToken) {
    return {
      restUrl: kvUrl.replace(/\/+$/, ""),
      restToken: kvToken,
    };
  }

  return { restUrl: null, restToken: null };
}

export function getPublicDemoServerConfig(
  env: Record<string, string | undefined> = process.env,
): PublicDemoServerConfig {
  const enabled = parseBooleanEnv(env.PUBLIC_DEMO_MODE);
  const githubRepoUrl = sanitizeExternalHttpUrl(env.NEXT_PUBLIC_GITHUB_REPO_URL);

  if (!enabled) {
    return {
      enabled: false,
      limits: DEFAULT_LOCAL_UPLOAD_LIMITS,
      turnstile: {
        enabled: false,
        siteKey: null,
        secretKey: null,
        allowedHostnames: [],
      },
      rateLimit: {
        enabled: false,
        restUrl: null,
        restToken: null,
        windowSeconds: PUBLIC_DEMO_RATE_LIMIT_WINDOW_SECONDS,
        maxTranscribesPerDay: PUBLIC_DEMO_DEFAULT_TRANSCRIBES_PER_DAY,
        maxRefinesPerDay: PUBLIC_DEMO_DEFAULT_REFINES_PER_DAY,
        maxByokPerDay: PUBLIC_DEMO_DEFAULT_BYOK_PER_DAY,
      },
      githubRepoUrl,
    };
  }

  const siteKey = env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null;
  const secretKey = env.TURNSTILE_SECRET_KEY?.trim() || null;
  const allowedHostnames = parseAllowedHostnames(
    env.TURNSTILE_ALLOWED_HOSTNAMES,
  );

  const { restUrl, restToken } = resolveUpstashCredentials(env);
  const maxTranscribesPerDay = parsePositiveIntEnv(
    env.PUBLIC_DEMO_MAX_TRANSCRIBES_PER_DAY,
    PUBLIC_DEMO_DEFAULT_TRANSCRIBES_PER_DAY,
  );
  const maxRefinesPerDay = parsePositiveIntEnv(
    env.PUBLIC_DEMO_MAX_REFINES_PER_DAY,
    PUBLIC_DEMO_DEFAULT_REFINES_PER_DAY,
  );
  const maxByokPerDay = parsePositiveIntEnv(
    env.PUBLIC_DEMO_MAX_BYOK_PER_DAY,
    PUBLIC_DEMO_DEFAULT_BYOK_PER_DAY,
  );

  return {
    enabled: true,
    limits: PUBLIC_DEMO_UPLOAD_LIMITS,
    turnstile: {
      enabled: Boolean(secretKey),
      siteKey,
      secretKey,
      allowedHostnames,
    },
    rateLimit: {
      enabled: Boolean(restUrl && restToken),
      restUrl,
      restToken,
      windowSeconds: PUBLIC_DEMO_RATE_LIMIT_WINDOW_SECONDS,
      maxTranscribesPerDay,
      maxRefinesPerDay,
      maxByokPerDay,
    },
    githubRepoUrl,
  };
}

export function getPublicDemoClientConfig(
  env: Record<string, string | undefined> = process.env,
): PublicDemoClientConfig {
  const server = getPublicDemoServerConfig(env);
  if (!server.enabled) {
    return {
      ...DEFAULT_LOCAL_CLIENT_CONFIG,
      githubRepoUrl: server.githubRepoUrl,
    };
  }

  return {
    enabled: true,
    maxFilesPerRequest: server.limits.maxFilesPerRequest,
    maxFileSizeBytes: server.limits.maxFileSizeBytes,
    maxTotalPayloadBytes: server.limits.maxTotalPayloadBytes,
    turnstileSiteKey:
      server.turnstile.enabled && server.turnstile.siteKey
        ? server.turnstile.siteKey
        : null,
    githubRepoUrl: server.githubRepoUrl,
    dailyTranscribeLimit: server.rateLimit.maxTranscribesPerDay,
    dailyRefineLimit: server.rateLimit.maxRefinesPerDay,
  };
}
