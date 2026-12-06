const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const DEFAULT_SCRIPT_LOAD_TIMEOUT_MS = 15_000;
const DEFAULT_TOKEN_TIMEOUT_MS = 25_000;

export interface TurnstileRenderOptions {
  sitekey: string;
  execution?: "render" | "execute";
  appearance?: "always" | "execute" | "interaction-only";
  theme?: "light" | "dark" | "auto";
  callback?: (token: string) => void;
  "error-callback"?: (errorCode?: string) => void;
  "expired-callback"?: () => void;
  "timeout-callback"?: () => void;
  "before-interactive-callback"?: () => void;
  "after-interactive-callback"?: () => void;
}

export interface TurnstileApi {
  render: (
    container: HTMLElement | string,
    options: TurnstileRenderOptions,
  ) => string;
  execute: (widgetIdOrContainer?: HTMLElement | string) => void;
  reset: (widgetIdOrContainer?: HTMLElement | string) => void;
  remove: (widgetIdOrContainer?: HTMLElement | string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export class TurnstileClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TurnstileClientError";
  }
}

function createAbortError(): Error {
  if (typeof DOMException === "function") {
    return new DOMException("Aborted", "AbortError");
  }
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

let scriptLoadPromise: Promise<TurnstileApi> | null = null;

function removeManagedScriptTag(script: HTMLScriptElement | null): void {
  if (script && script.parentNode) {
    script.parentNode.removeChild(script);
  }
}

export async function loadTurnstileScript(
  signal?: AbortSignal,
  timeoutMs: number = DEFAULT_SCRIPT_LOAD_TIMEOUT_MS,
): Promise<TurnstileApi> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new TurnstileClientError(
      "Verificação anti-bot indisponível fora do navegador.",
    );
  }

  if (window.turnstile) {
    return window.turnstile;
  }

  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise<TurnstileApi>((resolve, reject) => {
      let settled = false;
      let pollInterval: ReturnType<typeof setInterval> | null = null;
      let scriptElement = document.querySelector<HTMLScriptElement>(
        `script[src^="${TURNSTILE_SCRIPT_SRC}"]`,
      );

      const cleanup = () => {
        if (pollInterval !== null) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
        if (scriptElement) {
          scriptElement.onerror = null;
        }
      };

      const resolveOnce = (api: TurnstileApi) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(api);
      };

      const rejectOnce = (error: Error, removeScript: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        if (removeScript) {
          removeManagedScriptTag(scriptElement);
        }
        reject(error);
      };

      if (!scriptElement) {
        const script = document.createElement("script");
        script.src = TURNSTILE_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onerror = () => {
          rejectOnce(
            new TurnstileClientError(
              "Não foi possível carregar a verificação anti-bot (Cloudflare Turnstile). Verifique sua conexão ou bloqueadores.",
            ),
            true,
          );
        };
        scriptElement = script;
        document.head.appendChild(script);
      }

      const startedAt = Date.now();
      pollInterval = setInterval(() => {
        if (window.turnstile) {
          resolveOnce(window.turnstile);
          return;
        }

        if (Date.now() - startedAt >= timeoutMs) {
          rejectOnce(
            new TurnstileClientError(
              "Tempo esgotado ao carregar a verificação anti-bot. Recarregue a página ou desative bloqueadores.",
            ),
            true,
          );
        }
      }, 50);
    }).catch((error) => {
      scriptLoadPromise = null;
      throw error;
    });
  }

  const activeLoad = scriptLoadPromise;
  if (!signal) {
    return activeLoad;
  }

  return new Promise<TurnstileApi>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError());
    };

    if (signal.aborted) {
      reject(createAbortError());
      return;
    }

    signal.addEventListener("abort", onAbort, { once: true });
    activeLoad.then(
      (api) => {
        signal.removeEventListener("abort", onAbort);
        resolve(api);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

function linkAbortSignals(
  primary: AbortSignal,
  secondary?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();

  const abortFrom = (source: AbortSignal) => {
    if (!controller.signal.aborted) {
      controller.abort(source.reason);
    }
  };

  if (primary.aborted) {
    abortFrom(primary);
    return { signal: controller.signal, cleanup: () => undefined };
  }
  if (secondary?.aborted) {
    abortFrom(secondary);
    return { signal: controller.signal, cleanup: () => undefined };
  }

  const onPrimaryAbort = () => abortFrom(primary);
  const onSecondaryAbort = () => {
    if (secondary) {
      abortFrom(secondary);
    }
  };

  primary.addEventListener("abort", onPrimaryAbort, { once: true });
  secondary?.addEventListener("abort", onSecondaryAbort, { once: true });

  return {
    signal: controller.signal,
    cleanup: () => {
      primary.removeEventListener("abort", onPrimaryAbort);
      secondary?.removeEventListener("abort", onSecondaryAbort);
    },
  };
}

function waitForQueueTurn(
  turnPromise: Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError());
    };

    signal.addEventListener("abort", onAbort, { once: true });
    turnPromise.then(
      () => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) {
          reject(createAbortError());
        } else {
          resolve();
        }
      },
      () => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) {
          reject(createAbortError());
        } else {
          resolve();
        }
      },
    );
  });
}

export interface TurnstileTokenController {
  requestToken(signal?: AbortSignal): Promise<string>;
  dispose(): void;
}

export interface TurnstileTokenControllerParams {
  siteKey: string;
  getContainer: () => HTMLElement | null;
  getTheme?: () => "light" | "dark" | "auto";
  onInteractiveChange?: (interactive: boolean) => void;
  loadApi?: (signal?: AbortSignal) => Promise<TurnstileApi>;
  timeoutMs?: number;
}

interface PendingTokenRequest {
  epoch: number;
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
}

export function createTurnstileTokenController(
  params: TurnstileTokenControllerParams,
): TurnstileTokenController {
  const {
    siteKey,
    getContainer,
    getTheme,
    onInteractiveChange,
    loadApi = loadTurnstileScript,
    timeoutMs = DEFAULT_TOKEN_TIMEOUT_MS,
  } = params;

  const disposeController = new AbortController();
  let apiRef: TurnstileApi | null = null;
  let widgetId: string | null = null;
  let widgetDirty = false;
  let requestEpoch = 0;
  let activeEpoch = 0;
  let lastDeliveredToken: string | null = null;
  let pending: PendingTokenRequest | null = null;
  let queueTail: Promise<void> = Promise.resolve();
  let disposed = false;

  function safeSetInteractive(interactive: boolean) {
    onInteractiveChange?.(interactive);
  }

  function safeResetWidget(): boolean {
    if (apiRef && widgetId !== null) {
      try {
        apiRef.reset(widgetId);
        return true;
      } catch {
        // Ignora erro se widget já tiver sido removido do DOM
        return false;
      }
    }
    return false;
  }

  function settlePending(
    outcome: { ok: true; token: string } | { ok: false; error: Error },
    expectedEpoch?: number,
  ) {
    const current = pending;
    if (!current) {
      return;
    }
    if (
      expectedEpoch !== undefined &&
      (current.epoch !== expectedEpoch || activeEpoch !== expectedEpoch)
    ) {
      return;
    }

    pending = null;
    activeEpoch = 0;
    current.cleanup();
    safeSetInteractive(false);
    if (outcome.ok) {
      lastDeliveredToken = outcome.token;
      current.resolve(outcome.token);
    } else {
      current.reject(outcome.error);
    }
  }

  async function runSingleRequest(combinedSignal: AbortSignal): Promise<string> {
    if (disposed) {
      throw new TurnstileClientError(
        "Verificação anti-bot encerrada. Tente novamente.",
      );
    }

    if (combinedSignal.aborted) {
      throw createAbortError();
    }

    const api = await loadApi(combinedSignal);
    if (disposed) {
      throw new TurnstileClientError(
        "Verificação anti-bot encerrada. Tente novamente.",
      );
    }
    if (combinedSignal.aborted) {
      throw createAbortError();
    }

    const container = getContainer();
    if (!container) {
      throw new TurnstileClientError(
        "Área de verificação anti-bot indisponível. Recarregue a página.",
      );
    }

    apiRef = api;

    if (widgetId === null) {
      widgetId = api.render(container, {
        sitekey: siteKey,
        execution: "execute",
        appearance: "interaction-only",
        theme: getTheme?.() ?? "auto",
        callback: (token: string) => {
          const currentEpoch = activeEpoch;
          if (!pending || currentEpoch === 0) {
            return;
          }
          const trimmed = token.trim();
          if (!trimmed || trimmed === lastDeliveredToken) {
            widgetDirty = true;
            return;
          }
          settlePending({ ok: true, token: trimmed }, currentEpoch);
        },
        "error-callback": () => {
          const currentEpoch = activeEpoch;
          if (!pending || currentEpoch === 0) {
            return;
          }
          widgetDirty = true;
          settlePending(
            {
              ok: false,
              error: new TurnstileClientError(
                "A verificação anti-bot falhou. Tente novamente.",
              ),
            },
            currentEpoch,
          );
        },
        "expired-callback": () => {
          const currentEpoch = activeEpoch;
          widgetDirty = true;
          if (!pending || currentEpoch === 0) {
            return;
          }
          settlePending(
            {
              ok: false,
              error: new TurnstileClientError(
                "A verificação anti-bot expirou. Tente novamente.",
              ),
            },
            currentEpoch,
          );
        },
        "timeout-callback": () => {
          const currentEpoch = activeEpoch;
          widgetDirty = true;
          if (!pending || currentEpoch === 0) {
            return;
          }
          settlePending(
            {
              ok: false,
              error: new TurnstileClientError(
                "A verificação anti-bot demorou demais. Tente novamente.",
              ),
            },
            currentEpoch,
          );
        },
        "before-interactive-callback": () => {
          if (pending && activeEpoch !== 0) {
            safeSetInteractive(true);
          }
        },
        "after-interactive-callback": () => {
          safeSetInteractive(false);
        },
      });
      widgetDirty = false;
    }

    if (disposed) {
      throw new TurnstileClientError(
        "Verificação anti-bot encerrada. Tente novamente.",
      );
    }
    if (combinedSignal.aborted) {
      throw createAbortError();
    }

    const activeWidgetId = widgetId;

    // Reseta ANTES de registrar `pending` e `activeEpoch` para que callbacks síncronos
    // emitidos durante `reset()` não liquidem a nova requisição.
    if (widgetDirty) {
      try {
        api.reset(activeWidgetId);
        widgetDirty = false;
      } catch {
        throw new TurnstileClientError(
          "Não foi possível reiniciar a verificação anti-bot. Tente novamente.",
        );
      }
    }

    return new Promise<string>((resolve, reject) => {
      requestEpoch += 1;
      const myEpoch = requestEpoch;
      activeEpoch = myEpoch;

      const timer = setTimeout(() => {
        activeEpoch = 0;
        const resetOk = safeResetWidget();
        widgetDirty = !resetOk;
        settlePending({
          ok: false,
          error: new TurnstileClientError(
            "Tempo esgotado na verificação anti-bot. Tente novamente.",
          ),
        });
      }, timeoutMs);

      const onAbort = () => {
        activeEpoch = 0;
        const resetOk = safeResetWidget();
        widgetDirty = !resetOk;
        settlePending({
          ok: false,
          error: createAbortError(),
        });
      };

      const cleanup = () => {
        clearTimeout(timer);
        combinedSignal.removeEventListener("abort", onAbort);
      };

      pending = { epoch: myEpoch, resolve, reject, cleanup };
      combinedSignal.addEventListener("abort", onAbort, { once: true });

      try {
        widgetDirty = true;
        api.execute(activeWidgetId);
      } catch {
        settlePending(
          {
            ok: false,
            error: new TurnstileClientError(
              "Não foi possível iniciar a verificação anti-bot. Tente novamente.",
            ),
          },
          myEpoch,
        );
      }
    });
  }

  return {
    requestToken(signal?: AbortSignal): Promise<string> {
      if (disposed) {
        return Promise.reject(
          new TurnstileClientError(
            "Verificação anti-bot encerrada. Tente novamente.",
          ),
        );
      }

      if (signal?.aborted) {
        return Promise.reject(createAbortError());
      }

      const linked = linkAbortSignals(disposeController.signal, signal);
      const previousTurn = queueTail;

      const queuedExecution = previousTurn.then(async () => {
        if (disposed || linked.signal.aborted) {
          throw disposed
            ? new TurnstileClientError(
                "Verificação anti-bot encerrada. Tente novamente.",
              )
            : createAbortError();
        }
        return runSingleRequest(linked.signal);
      });

      queueTail = queuedExecution.then(
        () => undefined,
        () => undefined,
      );

      // Se o chamador abortar enquanto ainda aguarda na fila, rejeita imediatamente
      // em vez de deixar a promessa presa atrás de outra execução.
      const callerPromise = waitForQueueTurn(previousTurn, linked.signal).then(
        () => queuedExecution,
      );

      return callerPromise.finally(() => {
        linked.cleanup();
      });
    },

    dispose() {
      disposed = true;
      activeEpoch = 0;
      if (!disposeController.signal.aborted) {
        disposeController.abort();
      }
      settlePending({
        ok: false,
        error: createAbortError(),
      });
      if (apiRef && widgetId !== null) {
        try {
          apiRef.remove(widgetId);
        } catch {
          // Ignora erro na desmontagem
        }
      }
      widgetId = null;
      apiRef = null;
      widgetDirty = false;
      lastDeliveredToken = null;
    },
  };
}
