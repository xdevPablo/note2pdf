import { beforeEach, describe, expect, it, vi } from "vitest";
import { countIllegibleMarkers } from "@/modules/transcription/prompt";
import {
  BYOK_SESSION_STORAGE_KEY,
  clearByokApiKey,
  readByokApiKey,
  saveByokApiKey,
  subscribeByokApiKey,
  validateByokInputKey,
  type SessionStorageLike,
} from "@/modules/workspace/byok-storage";
import { createDemoSamplePages } from "@/modules/workspace/demo-sample";
import {
  sanitizeMarkdownLinkHref,
  transformMarkdownUrl,
} from "@/modules/workspace/print-document";
import {
  createTurnstileTokenController,
  loadTurnstileScript,
  type TurnstileApi,
  type TurnstileRenderOptions,
} from "@/modules/workspace/turnstile-client";

describe("demo-sample (zero cota)", () => {
  it("provides 2 static demo pages with [ilegível] in original and ready contextual refinement", () => {
    const pages = createDemoSamplePages();

    expect(pages).toHaveLength(2);
    expect(pages.map((page) => page.previewUrl)).toEqual([
      "/demo/pagina-01.svg",
      "/demo/pagina-02.svg",
    ]);

    for (const page of pages) {
      expect(page.isDemoSample).toBe(true);
      expect(page.activeVersion).toBe("original");
      expect(page.refinementStatus).toBe("ready");
      expect(page.illegibleCount).toBe(
        countIllegibleMarkers(page.originalMarkdown),
      );
      expect(page.illegibleCount).toBeGreaterThan(0);
      expect(page.refined).not.toBeNull();
      expect(page.refined!.inferences.length).toBeGreaterThan(0);
      expect(page.refined!.structureChanges.length).toBeGreaterThan(0);
      expect(countIllegibleMarkers(page.refined!.markdown)).toBe(0);
    }
  });
});

describe("byok-storage", () => {
  beforeEach(() => {
    clearByokApiKey(null);
  });

  it("validates format and saves/reads/clears key via sessionStorage", () => {
    expect(validateByokInputKey("")).toMatchObject({ ok: false });
    expect(validateByokInputKey("too-short")).toMatchObject({ ok: false });
    expect(validateByokInputKey("AIzaSy bad space key")).toMatchObject({
      ok: false,
    });
    expect(validateByokInputKey("AIzaSyChaveComAcentó123")).toMatchObject({
      ok: false,
    });
    expect(validateByokInputKey("  AIzaSyValidSessionKey12345  ")).toEqual({
      ok: true,
      key: "AIzaSyValidSessionKey12345",
    });

    const backing = new Map<string, string>();
    const mockStorage: SessionStorageLike = {
      getItem: (key) => backing.get(key) ?? null,
      setItem: (key, value) => {
        backing.set(key, value);
      },
      removeItem: (key) => {
        backing.delete(key);
      },
    };

    saveByokApiKey("AIzaSyValidSessionKey12345", mockStorage);
    expect(backing.get(BYOK_SESSION_STORAGE_KEY)).toBe(
      "AIzaSyValidSessionKey12345",
    );
    expect(readByokApiKey(mockStorage)).toBe("AIzaSyValidSessionKey12345");

    clearByokApiKey(mockStorage);
    expect(backing.has(BYOK_SESSION_STORAGE_KEY)).toBe(false);
    expect(readByokApiKey(mockStorage)).toBeNull();
  });

  it("falls back to in-memory storage when sessionStorage throws SecurityError", () => {
    const blockedStorage: SessionStorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };

    saveByokApiKey("AIzaSyMemoryOnlyKey98765", blockedStorage);
    expect(readByokApiKey(blockedStorage)).toBe("AIzaSyMemoryOnlyKey98765");

    clearByokApiKey(blockedStorage);
    expect(readByokApiKey(blockedStorage)).toBeNull();
  });

  it("notifies subscribers even when sessionStorage is unavailable (null)", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeByokApiKey(listener);

    try {
      saveByokApiKey("AIzaSyMemoryOnlyKey98765", null);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(readByokApiKey(null)).toBe("AIzaSyMemoryOnlyKey98765");

      clearByokApiKey(null);
      expect(listener).toHaveBeenCalledTimes(2);
      expect(readByokApiKey(null)).toBeNull();
    } finally {
      unsubscribe();
    }
  });
});

describe("turnstile-client (single-use lifecycle)", () => {
  it("renders once with execution=execute & interaction-only and resets before every subsequent request", async () => {
    let capturedOptions: TurnstileRenderOptions | null = null;
    let executionCount = 0;
    const interactiveEvents: boolean[] = [];

    const mockApi: TurnstileApi = {
      render: vi.fn((_container, options) => {
        capturedOptions = options;
        return "widget-1";
      }),
      reset: vi.fn(),
      remove: vi.fn(),
      execute: vi.fn(() => {
        executionCount += 1;
        const current = executionCount;
        queueMicrotask(() => {
          if (current === 2) {
            capturedOptions?.["before-interactive-callback"]?.();
            capturedOptions?.["after-interactive-callback"]?.();
          }
          capturedOptions?.callback?.(`single-use-token-${current}`);
        });
      }),
    };

    const fakeContainer = {} as HTMLElement;
    const controller = createTurnstileTokenController({
      siteKey: "1x00000000000000000000AA",
      getContainer: () => fakeContainer,
      loadApi: vi.fn().mockResolvedValue(mockApi),
      onInteractiveChange: (value) => interactiveEvents.push(value),
    });

    // Simula 1 chamada de /api/transcribe seguida de 2 páginas em lote de /api/refine
    const token1 = await controller.requestToken();
    const token2 = await controller.requestToken();
    const token3 = await controller.requestToken();

    expect([token1, token2, token3]).toEqual([
      "single-use-token-1",
      "single-use-token-2",
      "single-use-token-3",
    ]);
    expect(mockApi.render).toHaveBeenCalledTimes(1);
    expect(capturedOptions).toMatchObject({
      sitekey: "1x00000000000000000000AA",
      execution: "execute",
      appearance: "interaction-only",
    });
    expect(mockApi.execute).toHaveBeenCalledTimes(3);
    // Reset obrigatório antes das chamadas 2 e 3 (garantia single-use)
    expect(mockApi.reset).toHaveBeenCalledTimes(2);
    expect(interactiveEvents).toContain(true);
    expect(interactiveEvents[interactiveEvents.length - 1]).toBe(false);

    controller.dispose();
    expect(mockApi.remove).toHaveBeenCalledWith("widget-1");
  });

  it("aborts cleanly via AbortSignal during execution and resets widget for future requests", async () => {
    const abortController = new AbortController();
    const mockApi: TurnstileApi = {
      render: vi.fn(() => "widget-abort"),
      reset: vi.fn(),
      remove: vi.fn(),
      execute: vi.fn(() => {
        // Simula usuário cancelando o lote enquanto aguarda resolução do desafio Turnstile
        queueMicrotask(() => abortController.abort());
      }),
    };

    const controller = createTurnstileTokenController({
      siteKey: "1x00000000000000000000AA",
      getContainer: () => ({}) as HTMLElement,
      loadApi: vi.fn().mockResolvedValue(mockApi),
    });

    const promise = controller.requestToken(abortController.signal);

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(mockApi.reset).toHaveBeenCalledWith("widget-abort");

    controller.dispose();
  });

  it("avoids double-reset after abort, ignores sync reset callbacks and duplicate tokens, and aborts queued requests immediately", async () => {
    let capturedOptions: TurnstileRenderOptions | null = null;
    let execCount = 0;

    const mockApi: TurnstileApi = {
      render: vi.fn((_container, options) => {
        capturedOptions = options;
        return "widget-race";
      }),
      reset: vi.fn(() => {
        // Simula callback síncrono disparado durante reset() — não deve liquidar requisição nova
        capturedOptions?.["expired-callback"]?.();
      }),
      remove: vi.fn(),
      execute: vi.fn(() => {
        execCount += 1;
        const current = execCount;
        if (current === 2) {
          queueMicrotask(() => {
            capturedOptions?.callback?.("fresh-token-after-abort");
          });
        } else if (current === 3) {
          queueMicrotask(() => {
            // Token duplicado deve ser ignorado; apenas o token novo liquida
            capturedOptions?.callback?.("fresh-token-after-abort");
            capturedOptions?.callback?.("fresh-token-3");
          });
        }
      }),
    };

    const controller = createTurnstileTokenController({
      siteKey: "0x4AAAAAAARealSiteKey1234",
      getContainer: () => ({}) as HTMLElement,
      loadApi: vi.fn().mockResolvedValue(mockApi),
    });

    const abort1 = new AbortController();
    const abortQueued = new AbortController();

    const p1 = controller.requestToken(abort1.signal);
    const pQueued = controller.requestToken(abortQueued.signal);

    // Aborta requisição enfileirada enquanto p1 ainda está bloqueada
    abortQueued.abort();
    await expect(pQueued).rejects.toMatchObject({ name: "AbortError" });

    // Aborta p1 -> faz 1 reset limpo
    abort1.abort();
    await expect(p1).rejects.toMatchObject({ name: "AbortError" });
    expect(mockApi.reset).toHaveBeenCalledTimes(1);

    // Próxima requisição NÃO faz duplo reset após o reset já feito no abort
    const token2 = await controller.requestToken();
    expect(token2).toBe("fresh-token-after-abort");
    expect(mockApi.reset).toHaveBeenCalledTimes(1);

    // Terceira requisição reseta 1 vez (ignorando expired-callback síncrono) e ignora token duplicado
    const token3 = await controller.requestToken();
    expect(token3).toBe("fresh-token-3");
    expect(mockApi.reset).toHaveBeenCalledTimes(2);

    controller.dispose();
  });

  it("aborts pending loadApi on dispose() and removes failed script tag on error so retries succeed", async () => {
    let observedSignal: AbortSignal | undefined;
    const controller = createTurnstileTokenController({
      siteKey: "0x4AAAAAAARealSiteKey1234",
      getContainer: () => ({}) as HTMLElement,
      loadApi: (signal) => {
        observedSignal = signal;
        return new Promise<TurnstileApi>((_resolve, reject) => {
          signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        });
      },
    });

    const pending = controller.requestToken();
    await Promise.resolve();
    controller.dispose();

    expect(observedSignal?.aborted).toBe(true);
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });

    // Verifica limpeza da tag <script> em caso de onerror no loadTurnstileScript
    const headScripts: Array<{
      src: string;
      async: boolean;
      defer: boolean;
      onerror: (() => void) | null;
      parentNode: { removeChild: (node: unknown) => void } | null;
    }> = [];
    const fakeHead = {
      appendChild(node: (typeof headScripts)[number]) {
        node.parentNode = fakeHead;
        headScripts.push(node);
      },
      removeChild(node: unknown) {
        const idx = headScripts.indexOf(node as (typeof headScripts)[number]);
        if (idx >= 0) {
          headScripts.splice(idx, 1);
        }
      },
    };
    const fakeWindow: { turnstile?: TurnstileApi } = {};
    const fakeDocument = {
      head: fakeHead,
      querySelector: () => headScripts[0] ?? null,
      createElement: () => ({
        src: "",
        async: false,
        defer: false,
        onerror: null as (() => void) | null,
        parentNode: null as typeof fakeHead | null,
      }),
    };

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    Object.defineProperty(globalThis, "window", {
      value: fakeWindow,
      configurable: true,
    });
    Object.defineProperty(globalThis, "document", {
      value: fakeDocument,
      configurable: true,
    });

    try {
      const firstAttempt = loadTurnstileScript(undefined, 2_000);
      expect(headScripts).toHaveLength(1);
      headScripts[0].onerror?.();
      await expect(firstAttempt).rejects.toThrow("Cloudflare Turnstile");
      expect(headScripts).toHaveLength(0);

      const mockApi = {
        render: vi.fn(),
        execute: vi.fn(),
        reset: vi.fn(),
        remove: vi.fn(),
      } as unknown as TurnstileApi;
      const secondAttempt = loadTurnstileScript(undefined, 2_000);
      expect(headScripts).toHaveLength(1);
      fakeWindow.turnstile = mockApi;
      await expect(secondAttempt).resolves.toBe(mockApi);
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: prevWindow,
        configurable: true,
      });
      Object.defineProperty(globalThis, "document", {
        value: prevDocument,
        configurable: true,
      });
    }
  });
});

describe("markdown link and image security sanitization", () => {
  it("allows only http, https, and mailto links and strips all markdown image URLs", () => {
    expect(sanitizeMarkdownLinkHref("https://example.com/docs")).toBe(
      "https://example.com/docs",
    );
    expect(sanitizeMarkdownLinkHref("http://example.com")).toBe(
      "http://example.com/",
    );
    expect(sanitizeMarkdownLinkHref("mailto:test@example.com")).toBe(
      "mailto:test@example.com",
    );

    expect(sanitizeMarkdownLinkHref("javascript:alert(1)")).toBeNull();
    expect(sanitizeMarkdownLinkHref("data:text/html,<script>1</script>")).toBeNull();
    expect(sanitizeMarkdownLinkHref("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizeMarkdownLinkHref("irc://irc.example.com/room")).toBeNull();
    expect(sanitizeMarkdownLinkHref("//evil.example.com/phish")).toBeNull();
    expect(sanitizeMarkdownLinkHref("/api/transcribe")).toBeNull();

    expect(
      transformMarkdownUrl("https://evil.example/leak?p=1", "src", {
        tagName: "img",
      }),
    ).toBe("");
    expect(
      transformMarkdownUrl("javascript:alert(1)", "href", { tagName: "a" }),
    ).toBe("");
    expect(
      transformMarkdownUrl("https://example.com/page", "href", { tagName: "a" }),
    ).toBe("https://example.com/page");
  });
});
