import { describe, expect, it, vi } from "vitest";
import {
  PUBLIC_DEMO_DEFAULT_BYOK_PER_DAY,
  getPublicDemoClientConfig,
  getPublicDemoServerConfig,
  isCloudflareTurnstileTestKey,
} from "@/infra/public-demo-config";
import {
  enforcePublicDemoGuard,
  extractValidatedCustomApiKey,
  precheckPublicDemoRequest,
} from "@/infra/public-demo-guard";
import {
  consumeDailyRateLimit,
  extractClientIp,
  formatRetryAfterPtBr,
  hashClientIp,
} from "@/infra/rate-limiter";
import { verifyTurnstileToken } from "@/infra/turnstile-verifier";
import {
  BYOK_API_KEY_HEADER,
  LOCAL_MAX_FILES_PER_REQUEST,
  LOCAL_MAX_TOTAL_PAYLOAD_BYTES,
  PUBLIC_DEMO_MAX_FILES_PER_REQUEST,
  PUBLIC_DEMO_MAX_TOTAL_PAYLOAD_BYTES,
  TURNSTILE_TOKEN_HEADER,
  formatPayloadLimitMb,
} from "@/shared/public-demo";

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("public-demo-config", () => {
  it("preserves unlimited local defaults when PUBLIC_DEMO_MODE is unset or false", () => {
    const server = getPublicDemoServerConfig({
      PUBLIC_DEMO_MODE: "false",
      TURNSTILE_SECRET_KEY: "secret",
      UPSTASH_REDIS_REST_URL: "https://redis.example.com",
      UPSTASH_REDIS_REST_TOKEN: "token",
    });

    expect(server.enabled).toBe(false);
    expect(server.limits.maxFilesPerRequest).toBe(LOCAL_MAX_FILES_PER_REQUEST);
    expect(server.limits.maxTotalPayloadBytes).toBe(
      LOCAL_MAX_TOTAL_PAYLOAD_BYTES,
    );
    expect(server.turnstile.enabled).toBe(false);
    expect(server.rateLimit.enabled).toBe(false);

    const client = getPublicDemoClientConfig({ PUBLIC_DEMO_MODE: "false" });
    expect(client.enabled).toBe(false);
    expect(client.turnstileSiteKey).toBeNull();
    expect(client.maxFilesPerRequest).toBe(10);
    expect(client.maxTotalPayloadBytes).toBe(15 * 1024 * 1024);
  });

  it("applies public demo limits (3 pages / 4_000_000 bytes), KV fallback, and strips secrets from client config", () => {
    const env = {
      PUBLIC_DEMO_MODE: "true",
      PUBLIC_DEMO_MAX_TRANSCRIBES_PER_DAY: "5",
      PUBLIC_DEMO_MAX_REFINES_PER_DAY: "4",
      KV_REST_API_URL: "https://kv-fallback.upstash.io/",
      KV_REST_API_TOKEN: "kv-secret-token",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
      TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
      TURNSTILE_ALLOWED_HOSTNAMES: "Note2Pdf.Vercel.App, demo.example.com ",
      NEXT_PUBLIC_GITHUB_REPO_URL: "https://github.com/user/note2pdf",
    };

    const server = getPublicDemoServerConfig(env);
    expect(server.enabled).toBe(true);
    expect(server.limits.maxFilesPerRequest).toBe(
      PUBLIC_DEMO_MAX_FILES_PER_REQUEST,
    );
    expect(server.limits.maxTotalPayloadBytes).toBe(
      PUBLIC_DEMO_MAX_TOTAL_PAYLOAD_BYTES,
    );
    expect(server.rateLimit).toMatchObject({
      enabled: true,
      restUrl: "https://kv-fallback.upstash.io",
      restToken: "kv-secret-token",
      maxTranscribesPerDay: 5,
      maxRefinesPerDay: 4,
      maxByokPerDay: PUBLIC_DEMO_DEFAULT_BYOK_PER_DAY,
    });
    expect(server.turnstile).toMatchObject({
      enabled: true,
      allowedHostnames: ["note2pdf.vercel.app", "demo.example.com"],
    });

    const client = getPublicDemoClientConfig(env);
    expect(client).toEqual({
      enabled: true,
      maxFilesPerRequest: 3,
      maxFileSizeBytes: 4_000_000,
      maxTotalPayloadBytes: 4_000_000,
      turnstileSiteKey: "1x00000000000000000000AA",
      githubRepoUrl: "https://github.com/user/note2pdf",
      dailyTranscribeLimit: 5,
      dailyRefineLimit: 4,
    });
    expect(JSON.stringify(client)).not.toContain("kv-secret-token");
    expect(JSON.stringify(client)).not.toContain(env.TURNSTILE_SECRET_KEY);
  });

  it("hides GitHub URL when empty or non-http(s) and formats payload limits accurately", () => {
    expect(
      getPublicDemoClientConfig({
        PUBLIC_DEMO_MODE: "true",
        NEXT_PUBLIC_GITHUB_REPO_URL: "javascript:alert(1)",
      }).githubRepoUrl,
    ).toBeNull();
    expect(
      getPublicDemoClientConfig({
        PUBLIC_DEMO_MODE: "true",
        NEXT_PUBLIC_GITHUB_REPO_URL: "   ",
      }).githubRepoUrl,
    ).toBeNull();

    expect(formatPayloadLimitMb(15 * 1024 * 1024)).toBe("15 MB");
    expect(formatPayloadLimitMb(4 * 1024 * 1024)).toBe("4 MB");
    expect(formatPayloadLimitMb(4_000_000)).toBe("3,8 MB");
  });

  it("handles spaces/CRLF in PUBLIC_DEMO_MODE and requires exact 'true' value", () => {
    expect(
      getPublicDemoServerConfig({ PUBLIC_DEMO_MODE: "  TRUE \r\n" }).enabled,
    ).toBe(true);
    expect(getPublicDemoServerConfig({ PUBLIC_DEMO_MODE: "1" }).enabled).toBe(
      false,
    );
    expect(getPublicDemoServerConfig({ PUBLIC_DEMO_MODE: "yes" }).enabled).toBe(
      false,
    );
  });
});

describe("rate-limiter (Upstash REST)", () => {
  it("extracts Vercel/forwarded client IP cleanly, prevents spoofing outside Vercel, validates IPv6, and hashes before Redis key", () => {
    const headers = new Headers({
      "x-vercel-forwarded-for": "203.0.113.42:51234, 10.0.0.1",
      "x-forwarded-for": "198.51.100.2",
    });
    expect(extractClientIp(headers, { VERCEL: "1" })).toBe("203.0.113.42");

    // Fora da Vercel, ignora x-vercel-forwarded-for forjado e usa o último hop de x-forwarded-for
    const spoofedOutsideVercel = new Headers({
      "x-vercel-forwarded-for": "1.2.3.4",
      "x-forwarded-for": "9.9.9.9, 198.51.100.2",
    });
    expect(extractClientIp(spoofedOutsideVercel, {})).toBe("198.51.100.2");

    // Suporta IPv6 com colchetes e porta e descarta strings não-IP
    expect(
      extractClientIp(
        new Headers({ "x-vercel-forwarded-for": "[2001:DB8::1]:443" }),
        { VERCEL: "1" },
      ),
    ).toBe("2001:db8::1");
    expect(
      extractClientIp(
        new Headers({ "x-vercel-forwarded-for": "not-an-ip-spoof" }),
        { VERCEL: "1" },
      ),
    ).toBe("unknown");

    const hashA = hashClientIp("203.0.113.42");
    const hashB = hashClientIp("203.0.113.42");
    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(32);
    expect(hashA).not.toContain("203.0.113.42");
    expect(formatRetryAfterPtBr(3_660)).toBe("1h 1min");
  });

  it("clamps TTL=0 to 1 second instead of falling back to 24h and isolates BYOK bucket", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(createJsonResponse({ result: [4, 0] }))
      .mockResolvedValueOnce(createJsonResponse({ result: [31, 120] }));

    await expect(
      consumeDailyRateLimit({
        scope: "transcribe",
        clientIp: "203.0.113.42",
        restUrl: "https://demo.upstash.io",
        restToken: "secret-upstash",
        limit: 3,
        windowSeconds: 86_400,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: "DAILY_LIMIT_EXCEEDED",
      status: 429,
      details: {
        retryAfterSeconds: 1,
        keySource: "shared",
      },
    });

    await expect(
      consumeDailyRateLimit({
        scope: "refine",
        clientIp: "203.0.113.42",
        restUrl: "https://demo.upstash.io",
        restToken: "secret-upstash",
        limit: 30,
        windowSeconds: 86_400,
        keySource: "byok",
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: "DAILY_LIMIT_EXCEEDED",
      status: 429,
      details: {
        retryAfterSeconds: 120,
        limit: 30,
        keySource: "byok",
      },
    });

    const secondCallBody = String(fetchMock.mock.calls[1][1]?.body);
    expect(secondCallBody).toContain("note2pdf:rl:byok:refine:");
  });

  it("allows requests within daily limit and blocks with 429 DAILY_LIMIT_EXCEEDED when exceeded", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(createJsonResponse({ result: [2, 85_000] }))
      .mockResolvedValueOnce(createJsonResponse({ result: [4, 80_000] }));

    const ok = await consumeDailyRateLimit({
      scope: "transcribe",
      clientIp: "203.0.113.42",
      restUrl: "https://demo.upstash.io",
      restToken: "secret-upstash",
      limit: 3,
      windowSeconds: 86_400,
      fetchImpl: fetchMock,
    });

    expect(ok).toEqual({
      allowed: true,
      current: 2,
      limit: 3,
      remaining: 1,
      retryAfterSeconds: 85_000,
    });

    const firstCallInit = fetchMock.mock.calls[0][1];
    expect(firstCallInit?.headers).toMatchObject({
      Authorization: "Bearer secret-upstash",
    });
    expect(String(firstCallInit?.body)).not.toContain("203.0.113.42");

    await expect(
      consumeDailyRateLimit({
        scope: "transcribe",
        clientIp: "203.0.113.42",
        restUrl: "https://demo.upstash.io",
        restToken: "secret-upstash",
        limit: 3,
        windowSeconds: 86_400,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: "DAILY_LIMIT_EXCEEDED",
      status: 429,
      details: {
        retryAfterSeconds: 80_000,
        limit: 3,
        scope: "transcribe",
        keySource: "shared",
      },
    });
  });

  it("fails closed with 503 RATE_LIMIT_UNAVAILABLE when Upstash returns error or rejects", async () => {
    const errorFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(createJsonResponse({ error: "WRONGPASS" }, 401));

    await expect(
      consumeDailyRateLimit({
        scope: "refine",
        clientIp: "198.51.100.1",
        restUrl: "https://demo.upstash.io",
        restToken: "bad-token",
        limit: 3,
        windowSeconds: 86_400,
        fetchImpl: errorFetch,
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_UNAVAILABLE",
      status: 503,
    });
  });
});

describe("turnstile-verifier", () => {
  it("approves valid siteverify response and stays compatible with test keys when allowedHostnames is empty", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      createJsonResponse({
        success: true,
        hostname: "example.com",
      }),
    );

    await expect(
      verifyTurnstileToken({
        token: "XXXX.DUMMY.TOKEN.XXXX",
        secretKey: "1x0000000000000000000000000000000AA",
        remoteIp: "203.0.113.1",
        allowedHostnames: [],
        fetchImpl: fetchMock,
      }),
    ).resolves.toBeUndefined();
  });

  it("enforces TURNSTILE_ALLOWED_HOSTNAMES when configured and maps timeout-or-duplicate to 403", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({ success: true, hostname: "evil.example.org" }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({
          success: false,
          "error-codes": ["timeout-or-duplicate"],
        }),
      );

    await expect(
      verifyTurnstileToken({
        token: "token-1",
        secretKey: "secret",
        allowedHostnames: ["note2pdf.vercel.app"],
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: "TURNSTILE_FAILED",
      status: 403,
    });

    await expect(
      verifyTurnstileToken({
        token: "token-reused",
        secretKey: "secret",
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: "TURNSTILE_FAILED",
      status: 403,
    });

    await expect(
      verifyTurnstileToken({
        token: "",
        secretKey: "secret",
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: "TURNSTILE_FAILED",
      status: 403,
    });
  });
});

describe("public-demo-guard", () => {
  it("bypasses Turnstile, Upstash, and ignores BYOK header when PUBLIC_DEMO_MODE is false", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const request = new Request("http://localhost:3000/api/transcribe", {
      method: "POST",
      headers: {
        [BYOK_API_KEY_HEADER]: "AIzaSyExampleKey123456789",
      },
    });

    const result = await enforcePublicDemoGuard({
      request,
      scope: "transcribe",
      env: { PUBLIC_DEMO_MODE: "false" },
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({
      apiKeyOverride: undefined,
      usingCustomApiKey: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validates Turnstile and uses isolated secondary BYOK Upstash bucket instead of shared quota", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({ success: true, hostname: "note2pdf.vercel.app" }),
      )
      .mockResolvedValueOnce(createJsonResponse({ result: [1, 86_400] }));

    const request = new Request("https://note2pdf.vercel.app/api/transcribe", {
      method: "POST",
      headers: {
        [TURNSTILE_TOKEN_HEADER]: "fresh-turnstile-token",
        [BYOK_API_KEY_HEADER]: "AIzaSyCustomSessionKey12345",
      },
    });

    const result = await enforcePublicDemoGuard({
      request,
      scope: "transcribe",
      env: {
        NODE_ENV: "production",
        PUBLIC_DEMO_MODE: "true",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAARealSiteKey1234",
        TURNSTILE_SECRET_KEY: "0x4AAAAAAARealSecretKey1234",
        UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
        UPSTASH_REDIS_REST_TOKEN: "upstash-token",
        PUBLIC_DEMO_MAX_BYOK_PER_DAY: "30",
      },
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({
      apiKeyOverride: "AIzaSyCustomSessionKey12345",
      usingCustomApiKey: true,
    });
    // Turnstile + bucket secundário BYOK (sem consumir cota compartilhada)
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][1]?.body)).toContain(
      "note2pdf:rl:byok:transcribe:",
    );
  });

  it("rejects malformed/non-ASCII BYOK header and fails closed in production for missing Turnstile, dummy keys, or missing Upstash even with BYOK", async () => {
    expect(() => extractValidatedCustomApiKey("short")).toThrow(
      expect.objectContaining({ code: "INVALID_API_KEY", status: 401 }),
    );
    expect(() => extractValidatedCustomApiKey("key with spaces 12345")).toThrow(
      expect.objectContaining({ code: "INVALID_API_KEY", status: 401 }),
    );
    expect(() => extractValidatedCustomApiKey("AIzaSyChaveComAcentó123")).toThrow(
      expect.objectContaining({ code: "INVALID_API_KEY", status: 401 }),
    );

    expect(isCloudflareTurnstileTestKey("1x00000000000000000000AA")).toBe(true);
    expect(
      isCloudflareTurnstileTestKey("1x0000000000000000000000000000000AA"),
    ).toBe(true);
    expect(isCloudflareTurnstileTestKey("0x4AAAAAAARealSiteKey1234")).toBe(
      false,
    );

    const byokRequest = new Request("https://note2pdf.vercel.app/api/refine", {
      method: "POST",
      headers: {
        [BYOK_API_KEY_HEADER]: "AIzaSyCustomSessionKey12345",
        [TURNSTILE_TOKEN_HEADER]: "fresh-token",
      },
    });

    // Produção sem Turnstile falha fechado (503), inclusive com BYOK
    await expect(
      enforcePublicDemoGuard({
        request: byokRequest,
        scope: "refine",
        env: {
          NODE_ENV: "production",
          PUBLIC_DEMO_MODE: "true",
          UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
          UPSTASH_REDIS_REST_TOKEN: "token",
        },
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_UNAVAILABLE",
      status: 503,
    });

    // Produção com chaves de teste da Cloudflare falha fechado (503)
    await expect(
      enforcePublicDemoGuard({
        request: byokRequest,
        scope: "refine",
        env: {
          NODE_ENV: "production",
          PUBLIC_DEMO_MODE: "true",
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
          TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
          UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
          UPSTASH_REDIS_REST_TOKEN: "token",
        },
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_UNAVAILABLE",
      status: 503,
    });

    // Produção sem Upstash falha fechado (503) mesmo com BYOK + Turnstile real
    await expect(
      enforcePublicDemoGuard({
        request: byokRequest,
        scope: "refine",
        env: {
          NODE_ENV: "production",
          PUBLIC_DEMO_MODE: "true",
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAARealSiteKey1234",
          TURNSTILE_SECRET_KEY: "0x4AAAAAAARealSecretKey1234",
        },
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_UNAVAILABLE",
      status: 503,
    });

    // Pré-checagem síncrona rejeita falta de x-turnstile-token com 403 sem chamar rede
    expect(() =>
      precheckPublicDemoRequest({
        request: new Request("https://note2pdf.vercel.app/api/transcribe", {
          method: "POST",
        }),
        env: {
          NODE_ENV: "production",
          PUBLIC_DEMO_MODE: "true",
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAARealSiteKey1234",
          TURNSTILE_SECRET_KEY: "0x4AAAAAAARealSecretKey1234",
          UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
          UPSTASH_REDIS_REST_TOKEN: "token",
        },
      }),
    ).toThrow(expect.objectContaining({ code: "TURNSTILE_FAILED", status: 403 }));
  });

  it("fails closed with 503 when Turnstile is half-configured (site key without secret or secret without site key)", async () => {
    const request = new Request("https://note2pdf.vercel.app/api/transcribe", {
      method: "POST",
    });

    await expect(
      enforcePublicDemoGuard({
        request,
        scope: "transcribe",
        env: {
          NODE_ENV: "production",
          PUBLIC_DEMO_MODE: "true",
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAARealSiteKey1234",
          UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
          UPSTASH_REDIS_REST_TOKEN: "token",
        },
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_UNAVAILABLE",
      status: 503,
    });

    await expect(
      enforcePublicDemoGuard({
        request,
        scope: "transcribe",
        env: {
          NODE_ENV: "development",
          PUBLIC_DEMO_MODE: "true",
          TURNSTILE_SECRET_KEY: "0x4AAAAAAARealSecretKey1234",
        },
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_UNAVAILABLE",
      status: 503,
    });
  });
});
