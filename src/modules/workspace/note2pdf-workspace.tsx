"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  KeyRound,
  Loader2,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  RefinePageResponse,
  TranscribeResponse,
  TranscriptionLocale,
} from "@/modules/transcription/types";
import type { ErrorResponseBody } from "@/shared/errors";
import {
  BYOK_API_KEY_HEADER,
  DEFAULT_LOCAL_CLIENT_CONFIG,
  TURNSTILE_TOKEN_HEADER,
  formatPayloadLimitMb,
  type PublicDemoClientConfig,
} from "@/shared/public-demo";
import { BrandLogo } from "./brand-logo";
import {
  clearByokApiKey,
  getByokServerSnapshot,
  readByokApiKey,
  saveByokApiKey,
  subscribeByokApiKey,
} from "./byok-storage";
import {
  DEMO_SAMPLE_DOCUMENT_TITLE,
  DEMO_SAMPLE_MODEL_LABEL,
  createDemoSamplePages,
} from "./demo-sample";
import { resizeImageForUpload } from "./image-resizer";
import { PrintDocument } from "./print-document";
import {
  QuotaFallbackModal,
  type QuotaFallbackReason,
} from "./quota-fallback-modal";
import { ReviewStage } from "./review-stage";
import { ThemeToggle } from "./theme-toggle";
import {
  TurnstileClientError,
  createTurnstileTokenController,
  type TurnstileTokenController,
} from "./turnstile-client";
import type {
  BatchRefinementProgress,
  PageVersionKey,
  QueuedPageItem,
  ReviewPageItem,
  WorkspaceStage,
} from "./types";
import { UploadStage } from "./upload-stage";
import {
  applyPageRefinement,
  dismissPageRefinementError,
  formatIsoDate,
  getPendingRefinementPages,
  getRefinablePages,
  moveItem,
  restoreAiRefinementSnapshot,
  setPageActiveVersion,
  setPageRefinementState,
  shouldWarnBeforeUnload,
  updatePageMarkdown,
} from "./workspace-utils";

const CONFIRM_RESET_TIMEOUT_MS = 4_000;
const BATCH_STEP_DELAY_MS = 500;

function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }

    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === "AbortError"
  );
}

function isTranscribeResponse(value: unknown): value is TranscribeResponse {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as { pages?: unknown; model?: unknown };
  if (!Array.isArray(candidate.pages) || candidate.pages.length === 0) {
    return false;
  }

  if (candidate.model !== undefined && typeof candidate.model !== "string") {
    return false;
  }

  return candidate.pages.every(
    (page) =>
      typeof page === "object" &&
      page !== null &&
      typeof (page as { pageNumber?: unknown }).pageNumber === "number" &&
      typeof (page as { fileName?: unknown }).fileName === "string" &&
      typeof (page as { markdown?: unknown }).markdown === "string" &&
      typeof (page as { illegibleCount?: unknown }).illegibleCount === "number",
  );
}

function isRefinePageResponse(value: unknown): value is RefinePageResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { markdown?: unknown }).markdown === "string" &&
    Array.isArray((value as { inferences?: unknown }).inferences) &&
    Array.isArray((value as { structureChanges?: unknown }).structureChanges) &&
    typeof (value as { summary?: unknown }).summary === "string"
  );
}

function createPageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `page-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isErrorResponseBody(value: unknown): value is ErrorResponseBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof (value as { error?: { message?: unknown } }).error?.message === "string"
  );
}

interface Note2PdfWorkspaceProps {
  publicDemo?: PublicDemoClientConfig;
}

export function Note2PdfWorkspace({
  publicDemo = DEFAULT_LOCAL_CLIENT_CONFIG,
}: Note2PdfWorkspaceProps) {
  const maxFilesPerRequest = publicDemo.maxFilesPerRequest;
  const maxFileSizeBytes = publicDemo.maxFileSizeBytes;
  const maxTotalPayloadBytes = publicDemo.maxTotalPayloadBytes;
  const maxPayloadLabel = formatPayloadLimitMb(maxTotalPayloadBytes);

  const [stage, setStage] = useState<WorkspaceStage>("upload");
  const [locale, setLocale] = useState<TranscriptionLocale>("pt-BR");
  const [queuedItems, setQueuedItems] = useState<QueuedPageItem[]>([]);
  const [reviewPages, setReviewPages] = useState<ReviewPageItem[]>([]);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [documentTitle, setDocumentTitle] = useState<string>(
    () => `Anotações ${formatIsoDate()}`,
  );
  const [pageBreakBetweenPages, setPageBreakBetweenPages] =
    useState<boolean>(false);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const [resizingProgress, setResizingProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmNewSession, setConfirmNewSession] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] =
    useState<BatchRefinementProgress | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const storedByokApiKey = useSyncExternalStore(
    subscribeByokApiKey,
    () => (publicDemo.enabled ? readByokApiKey() : null),
    getByokServerSnapshot,
  );
  const byokApiKey = publicDemo.enabled ? storedByokApiKey : null;
  const [quotaFallbackReason, setQuotaFallbackReason] =
    useState<QuotaFallbackReason | null>(null);
  const [isQuotaModalOpen, setIsQuotaModalOpen] = useState<boolean>(false);
  const [isTurnstileInteractive, setIsTurnstileInteractive] =
    useState<boolean>(false);

  const objectUrlsRef = useRef<Set<string>>(new Set());
  const reviewPagesRef = useRef<ReviewPageItem[]>(reviewPages);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcribeAbortControllerRef = useRef<AbortController | null>(null);
  const refineAbortControllerRef = useRef<AbortController | null>(null);
  const sessionGenerationRef = useRef<number>(0);
  const isResizingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const byokApiKeyRef = useRef<string | null>(null);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileControllerRef = useRef<TurnstileTokenController | null>(null);

  useEffect(() => {
    reviewPagesRef.current = reviewPages;
  }, [reviewPages]);

  useEffect(() => {
    byokApiKeyRef.current = byokApiKey;
  }, [byokApiKey]);

  useEffect(() => {
    if (!publicDemo.enabled || !publicDemo.turnstileSiteKey) {
      turnstileControllerRef.current?.dispose();
      turnstileControllerRef.current = null;
      return;
    }

    const controller = createTurnstileTokenController({
      siteKey: publicDemo.turnstileSiteKey,
      getContainer: () => turnstileContainerRef.current,
      getTheme: () =>
        document.documentElement.dataset.theme === "dark" ? "dark" : "light",
      onInteractiveChange: (interactive) => {
        if (isMountedRef.current) {
          setIsTurnstileInteractive(interactive);
        }
      },
    });
    turnstileControllerRef.current = controller;

    return () => {
      controller.dispose();
      if (turnstileControllerRef.current === controller) {
        turnstileControllerRef.current = null;
      }
    };
  }, [publicDemo.enabled, publicDemo.turnstileSiteKey]);

  const buildPublicDemoHeaders = useCallback(
    async (signal: AbortSignal): Promise<Headers> => {
      const headers = new Headers();
      if (!publicDemo.enabled) {
        return headers;
      }

      if (publicDemo.turnstileSiteKey) {
        const turnstile = turnstileControllerRef.current;
        if (!turnstile) {
          throw new TurnstileClientError(
            "Verificação anti-bot ainda está inicializando. Tente novamente.",
          );
        }

        const token = await turnstile.requestToken(signal);
        if (signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        headers.set(TURNSTILE_TOKEN_HEADER, token);
      }

      // Lê a chave BYOK somente após concluir o Turnstile para evitar envio de chave removida em voo.
      if (byokApiKeyRef.current) {
        headers.set(BYOK_API_KEY_HEADER, byokApiKeyRef.current);
      }

      return headers;
    },
    [publicDemo.enabled, publicDemo.turnstileSiteKey],
  );

  const cancelActiveTranscription = useCallback(() => {
    if (transcribeAbortControllerRef.current !== null) {
      transcribeAbortControllerRef.current.abort();
      transcribeAbortControllerRef.current = null;
    }
  }, []);

  const cancelActiveRefinement = useCallback(() => {
    if (refineAbortControllerRef.current !== null) {
      refineAbortControllerRef.current.abort();
      refineAbortControllerRef.current = null;
    }
    setBatchProgress(null);
    setReviewPages((prev) =>
      prev.map((page) =>
        page.refinementStatus === "refining"
          ? {
              ...page,
              refinementStatus: page.refined !== null ? "ready" : "idle",
            }
          : page,
      ),
    );
  }, []);

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== null) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
  }, []);

  const revokeUrlIfUnused = useCallback((url: string) => {
    const usedInReview = reviewPagesRef.current.some(
      (page) => page.previewUrl === url,
    );
    if (!usedInReview && objectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      objectUrlsRef.current.delete(url);
    }
  }, []);

  const revokeAllUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (transcribeAbortControllerRef.current !== null) {
        transcribeAbortControllerRef.current.abort();
        transcribeAbortControllerRef.current = null;
      }
      if (refineAbortControllerRef.current !== null) {
        refineAbortControllerRef.current.abort();
        refineAbortControllerRef.current = null;
      }
      clearConfirmTimer();
      revokeAllUrls();
    };
  }, [clearConfirmTimer, revokeAllUrls]);

  const handleAddFiles = useCallback(
    async (incoming: FileList | File[]) => {
      if (
        isResizingRef.current ||
        isResizing ||
        transcribeAbortControllerRef.current !== null ||
        stage === "transcribing"
      ) {
        return;
      }

      const files = Array.from(incoming);
      if (files.length === 0) {
        return;
      }

      setErrorMessage(null);
      const availableSlots = maxFilesPerRequest - queuedItems.length;
      if (availableSlots <= 0) {
        setErrorMessage(
          `Limite máximo de ${maxFilesPerRequest} páginas atingido. Remova uma imagem para adicionar outra.`,
        );
        return;
      }

      const filesToProcess = files.slice(0, availableSlots);
      const errors: string[] = [];

      if (files.length > availableSlots) {
        errors.push(
          `Apenas as primeiras ${availableSlots} imagens foram aceitas (limite de ${maxFilesPerRequest} páginas).`,
        );
      }

      const runGeneration = sessionGenerationRef.current;
      isResizingRef.current = true;
      setIsResizing(true);
      setResizingProgress({ current: 0, total: filesToProcess.length });
      const added: QueuedPageItem[] = [];
      try {
        let runningPayloadBytes = queuedItems.reduce(
          (sum, item) => sum + item.sizeBytes,
          0,
        );

        for (let index = 0; index < filesToProcess.length; index += 1) {
          const file = filesToProcess[index];
          if (
            !isMountedRef.current ||
            sessionGenerationRef.current !== runGeneration
          ) {
            for (const item of added) {
              URL.revokeObjectURL(item.previewUrl);
              objectUrlsRef.current.delete(item.previewUrl);
            }
            return;
          }

          setResizingProgress({
            current: index + 1,
            total: filesToProcess.length,
          });

          try {
            const resized = await resizeImageForUpload(file, {
              maxBytes: maxFileSizeBytes,
            });

            if (
              !isMountedRef.current ||
              sessionGenerationRef.current !== runGeneration
            ) {
              for (const item of added) {
                URL.revokeObjectURL(item.previewUrl);
                objectUrlsRef.current.delete(item.previewUrl);
              }
              return;
            }

            if (runningPayloadBytes + resized.sizeBytes > maxTotalPayloadBytes) {
              errors.push(
                `"${file.name}" excede o limite total de ${maxPayloadLabel} para o lote.`,
              );
              continue;
            }

            const previewUrl = URL.createObjectURL(resized.file);
            objectUrlsRef.current.add(previewUrl);
            runningPayloadBytes += resized.sizeBytes;

            added.push({
              id: createPageId(),
              file: resized.file,
              originalName: file.name,
              originalSizeBytes: resized.originalSizeBytes,
              sizeBytes: resized.sizeBytes,
              width: resized.width,
              height: resized.height,
              wasCompressed: resized.wasCompressed,
              previewUrl,
            });
          } catch (error) {
            const message =
              error instanceof Error && error.name === "ImageResizeError"
                ? error.message
                : `Não foi possível processar "${file.name}".`;
            errors.push(message);
          }
        }

        if (
          !isMountedRef.current ||
          sessionGenerationRef.current !== runGeneration
        ) {
          for (const item of added) {
            URL.revokeObjectURL(item.previewUrl);
            objectUrlsRef.current.delete(item.previewUrl);
          }
          return;
        }

        if (added.length > 0) {
          setQueuedItems((prev) => [...prev, ...added]);
        }

        if (errors.length > 0) {
          setErrorMessage(errors.join(" "));
        }
      } finally {
        isResizingRef.current = false;
        if (isMountedRef.current) {
          setIsResizing(false);
          setResizingProgress(null);
        }
      }
    },
    [
      isResizing,
      maxFileSizeBytes,
      maxFilesPerRequest,
      maxPayloadLabel,
      maxTotalPayloadBytes,
      queuedItems,
      stage,
    ],
  );

  const handleMoveItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueuedItems((prev) => moveItem(prev, fromIndex, toIndex));
  }, []);

  const handleRemoveItem = useCallback(
    (id: string) => {
      setQueuedItems((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target) {
          revokeUrlIfUnused(target.previewUrl);
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [revokeUrlIfUnused],
  );

  const handleClearAll = useCallback(() => {
    sessionGenerationRef.current += 1;
    cancelActiveTranscription();
    cancelActiveRefinement();
    setBatchNotice(null);
    revokeAllUrls();
    setQueuedItems([]);
    setReviewPages([]);
    setActivePageIndex(0);
    setModelUsed(null);
    setErrorMessage(null);
  }, [cancelActiveRefinement, cancelActiveTranscription, revokeAllUrls]);

  const handleTranscribe = useCallback(async () => {
    if (
      queuedItems.length === 0 ||
      isResizingRef.current ||
      isResizing ||
      transcribeAbortControllerRef.current !== null ||
      stage === "transcribing"
    ) {
      return;
    }

    sessionGenerationRef.current += 1;
    const runGeneration = sessionGenerationRef.current;
    cancelActiveTranscription();
    cancelActiveRefinement();
    const controller = new AbortController();
    transcribeAbortControllerRef.current = controller;

    setBatchNotice(null);
    setErrorMessage(null);
    setQuotaFallbackReason(null);
    setIsQuotaModalOpen(false);
    setStage("transcribing");

    try {
      const headers = await buildPublicDemoHeaders(controller.signal);

      if (
        controller.signal.aborted ||
        !isMountedRef.current ||
        sessionGenerationRef.current !== runGeneration
      ) {
        return;
      }

      const formData = new FormData();
      formData.append("locale", locale);
      for (const item of queuedItems) {
        formData.append("images", item.file, item.file.name);
      }

      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers,
        body: formData,
        signal: controller.signal,
      });

      if (
        controller.signal.aborted ||
        !isMountedRef.current ||
        sessionGenerationRef.current !== runGeneration
      ) {
        return;
      }

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (
        controller.signal.aborted ||
        !isMountedRef.current ||
        sessionGenerationRef.current !== runGeneration
      ) {
        return;
      }

      if (!response.ok) {
        const errorBody = isErrorResponseBody(payload) ? payload.error : null;
        const apiMessage =
          errorBody?.message ??
          "Não foi possível concluir a transcrição. Tente novamente.";
        setErrorMessage(apiMessage);

        if (
          publicDemo.enabled &&
          (response.status === 429 ||
            (response.status === 401 && errorBody?.code === "INVALID_API_KEY"))
        ) {
          const fallbackCode =
            errorBody?.code === "DAILY_LIMIT_EXCEEDED" ||
            errorBody?.code === "INVALID_API_KEY"
              ? errorBody.code
              : "RATE_LIMITED";
          setQuotaFallbackReason({
            code: fallbackCode,
            message: apiMessage,
            keySource: errorBody?.details?.keySource,
            action: "transcribe",
          });
          setIsQuotaModalOpen(true);
        }

        setStage("upload");
        return;
      }

      if (!isTranscribeResponse(payload)) {
        setErrorMessage(
          "A resposta da transcrição veio em formato inesperado. Tente novamente.",
        );
        setStage("upload");
        return;
      }

      const activeQueueUrls = new Set(queuedItems.map((item) => item.previewUrl));
      for (const url of [...objectUrlsRef.current]) {
        if (!activeQueueUrls.has(url)) {
          URL.revokeObjectURL(url);
          objectUrlsRef.current.delete(url);
        }
      }

      const mappedPages: ReviewPageItem[] = payload.pages.map((page, index) => {
        const queued = queuedItems[index];
        return {
          id: queued?.id ?? `review-${page.pageNumber}`,
          pageNumber: page.pageNumber,
          fileName: queued?.originalName ?? page.fileName,
          previewUrl: queued?.previewUrl ?? "",
          sourceFile:
            queued?.file ??
            new File([], page.fileName, { type: "image/jpeg" }),
          originalMarkdown: page.markdown,
          refined: null,
          activeVersion: "original",
          refinementStatus: "idle",
          refinementError: null,
          markdown: page.markdown,
          illegibleCount: page.illegibleCount,
        };
      });

      setReviewPages(mappedPages);
      setActivePageIndex(0);
      setModelUsed(payload.model ?? null);
      setStage("review");
    } catch (error) {
      if (
        controller.signal.aborted ||
        isAbortError(error) ||
        !isMountedRef.current ||
        sessionGenerationRef.current !== runGeneration
      ) {
        return;
      }

      setErrorMessage(
        error instanceof TurnstileClientError
          ? error.message
          : "Falha de conexão ao enviar as páginas. Verifique sua rede e tente novamente.",
      );
      setStage("upload");
    } finally {
      if (transcribeAbortControllerRef.current === controller) {
        transcribeAbortControllerRef.current = null;
      }
    }
  }, [
    buildPublicDemoHeaders,
    cancelActiveRefinement,
    cancelActiveTranscription,
    isResizing,
    locale,
    publicDemo.enabled,
    queuedItems,
    stage,
  ]);

  const executeSinglePageRefinement = useCallback(
    async (
      page: ReviewPageItem,
      signal: AbortSignal,
      runGeneration: number,
    ): Promise<
      | { status: "ok" }
      | { status: "aborted" }
      | { status: "error"; code?: string; message: string }
    > => {
      if (page.isDemoSample) {
        return { status: "aborted" };
      }

      setReviewPages((prev) =>
        setPageRefinementState(prev, page.id, "refining", null),
      );

      try {
        const headers = await buildPublicDemoHeaders(signal);

        if (signal.aborted || sessionGenerationRef.current !== runGeneration) {
          if (sessionGenerationRef.current === runGeneration) {
            setReviewPages((prev) => dismissPageRefinementError(prev, page.id));
          }
          return { status: "aborted" };
        }

        const formData = new FormData();
        formData.append("image", page.sourceFile, page.sourceFile.name);
        formData.append("markdown", page.originalMarkdown);
        formData.append("locale", locale);
        formData.append("pageNumber", String(page.pageNumber));

        const response = await fetch("/api/refine", {
          method: "POST",
          headers,
          body: formData,
          signal,
        });

        if (signal.aborted || sessionGenerationRef.current !== runGeneration) {
          if (sessionGenerationRef.current === runGeneration) {
            setReviewPages((prev) => dismissPageRefinementError(prev, page.id));
          }
          return { status: "aborted" };
        }

        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (
          signal.aborted ||
          !isMountedRef.current ||
          sessionGenerationRef.current !== runGeneration
        ) {
          if (
            isMountedRef.current &&
            sessionGenerationRef.current === runGeneration
          ) {
            setReviewPages((prev) => dismissPageRefinementError(prev, page.id));
          }
          return { status: "aborted" };
        }

        if (!response.ok) {
          const errorBody = isErrorResponseBody(payload) ? payload.error : null;
          const code = errorBody?.code;
          const apiMessage =
            errorBody?.message ??
            "Não foi possível concluir a revisão contextual. Tente novamente.";
          setReviewPages((prev) =>
            setPageRefinementState(prev, page.id, "error", apiMessage),
          );

          if (
            publicDemo.enabled &&
            (response.status === 429 ||
              (response.status === 401 && code === "INVALID_API_KEY"))
          ) {
            const fallbackCode =
              code === "DAILY_LIMIT_EXCEEDED" || code === "INVALID_API_KEY"
                ? code
                : "RATE_LIMITED";
            setQuotaFallbackReason({
              code: fallbackCode,
              message: apiMessage,
              keySource: errorBody?.details?.keySource,
              action: "refine",
            });
            setIsQuotaModalOpen(true);
          }

          return { status: "error", code, message: apiMessage };
        }

        if (!isRefinePageResponse(payload)) {
          const message =
            "A resposta da revisão contextual veio em formato inesperado. Tente novamente.";
          setReviewPages((prev) =>
            setPageRefinementState(prev, page.id, "error", message),
          );
          return { status: "error", message };
        }

        setReviewPages((prev) => applyPageRefinement(prev, page.id, payload));
        return { status: "ok" };
      } catch (error) {
        if (
          signal.aborted ||
          isAbortError(error) ||
          sessionGenerationRef.current !== runGeneration
        ) {
          if (sessionGenerationRef.current === runGeneration) {
            setReviewPages((prev) => dismissPageRefinementError(prev, page.id));
          }
          return { status: "aborted" };
        }

        const message =
          error instanceof TurnstileClientError
            ? error.message
            : "Falha de conexão ao revisar esta página. Verifique sua rede e tente novamente.";
        setReviewPages((prev) =>
          setPageRefinementState(prev, page.id, "error", message),
        );
        return { status: "error", message };
      }
    },
    [buildPublicDemoHeaders, locale, publicDemo.enabled],
  );

  const handleRefinePage = useCallback(
    async (pageIndex: number) => {
      if (refineAbortControllerRef.current !== null) {
        return;
      }

      const target = reviewPagesRef.current[pageIndex];
      if (
        !target ||
        target.isDemoSample ||
        target.originalMarkdown.trim().length === 0
      ) {
        return;
      }

      const controller = new AbortController();
      refineAbortControllerRef.current = controller;
      const runGeneration = sessionGenerationRef.current;
      setBatchNotice(null);

      try {
        await executeSinglePageRefinement(
          target,
          controller.signal,
          runGeneration,
        );
      } finally {
        if (refineAbortControllerRef.current === controller) {
          refineAbortControllerRef.current = null;
        }
      }
    },
    [executeSinglePageRefinement],
  );

  const handleRefineBatch = useCallback(
    async (scope: "pending" | "all") => {
      if (refineAbortControllerRef.current !== null) {
        return;
      }

      const snapshot = reviewPagesRef.current.filter(
        (page) => !page.isDemoSample,
      );
      const targets =
        scope === "pending"
          ? getPendingRefinementPages(snapshot)
          : getRefinablePages(snapshot);

      if (targets.length === 0) {
        return;
      }

      const controller = new AbortController();
      refineAbortControllerRef.current = controller;
      const runGeneration = sessionGenerationRef.current;
      setBatchNotice(null);

      let completed = 0;

      try {
        for (let index = 0; index < targets.length; index += 1) {
          if (
            controller.signal.aborted ||
            sessionGenerationRef.current !== runGeneration
          ) {
            break;
          }

          const targetId = targets[index].id;
          const latestPage = reviewPagesRef.current.find(
            (page) => page.id === targetId,
          );
          if (!latestPage || latestPage.originalMarkdown.trim().length === 0) {
            continue;
          }

          setBatchProgress({
            completed,
            total: targets.length,
            currentPageNumber: latestPage.pageNumber,
          });

          const outcome = await executeSinglePageRefinement(
            latestPage,
            controller.signal,
            runGeneration,
          );

          if (sessionGenerationRef.current !== runGeneration) {
            return;
          }

          if (outcome.status === "aborted") {
            setBatchNotice(
              completed > 0
                ? `Revisão em lote cancelada (${completed} de ${targets.length} concluída${completed === 1 ? "" : "s"}).`
                : "Revisão em lote cancelada.",
            );
            return;
          }

          if (outcome.status === "error") {
            const pageLabel = String(latestPage.pageNumber).padStart(2, "0");
            const prefix =
              outcome.code === "RATE_LIMITED" ||
              outcome.code === "DAILY_LIMIT_EXCEEDED"
                ? `Lote pausado na pág. ${pageLabel} por limite de cota`
                : outcome.code === "INVALID_API_KEY"
                  ? `Lote pausado na pág. ${pageLabel}: chave API recusada`
                  : `Lote interrompido na pág. ${pageLabel}`;
            setBatchNotice(
              `${prefix} (${completed} de ${targets.length} concluída${completed === 1 ? "" : "s"}). Use "Revisar pendentes" para retomar.`,
            );
            return;
          }

          completed += 1;

          if (index < targets.length - 1) {
            try {
              await waitWithAbort(BATCH_STEP_DELAY_MS, controller.signal);
            } catch {
              if (sessionGenerationRef.current === runGeneration) {
                setBatchNotice(
                  `Revisão em lote cancelada (${completed} de ${targets.length} concluída${completed === 1 ? "" : "s"}).`,
                );
              }
              return;
            }
          }
        }

        if (
          !controller.signal.aborted &&
          sessionGenerationRef.current === runGeneration
        ) {
          setBatchNotice(
            `Revisão em lote concluída: ${completed} ${completed === 1 ? "página revisada" : "páginas revisadas"} com IA.`,
          );
        }
      } finally {
        if (refineAbortControllerRef.current === controller) {
          refineAbortControllerRef.current = null;
        }
        if (sessionGenerationRef.current === runGeneration) {
          setBatchProgress(null);
        }
      }
    },
    [executeSinglePageRefinement],
  );

  const handleSelectPageVersion = useCallback(
    (pageIndex: number, version: PageVersionKey) => {
      setReviewPages((prev) => setPageActiveVersion(prev, pageIndex, version));
    },
    [],
  );

  const handleRestoreAiSnapshot = useCallback((pageIndex: number) => {
    setReviewPages((prev) => restoreAiRefinementSnapshot(prev, pageIndex));
  }, []);

  const handleDismissPageRefinementError = useCallback((pageId: string) => {
    setReviewPages((prev) => dismissPageRefinementError(prev, pageId));
  }, []);

  const handleUpdatePageMarkdown = useCallback(
    (pageIndex: number, nextMarkdown: string) => {
      setReviewPages((prev) =>
        updatePageMarkdown(prev, pageIndex, nextMarkdown),
      );
    },
    [],
  );

  const handleBackToQueue = useCallback(() => {
    cancelActiveRefinement();
    clearConfirmTimer();
    setConfirmNewSession(false);
    setStage("upload");
    setErrorMessage(null);
  }, [cancelActiveRefinement, clearConfirmTimer]);

  const handleResumeReview = useCallback(() => {
    if (reviewPages.length > 0 && stage !== "transcribing") {
      setErrorMessage(null);
      setStage("review");
    }
  }, [reviewPages.length, stage]);

  const handleNewSession = useCallback(() => {
    sessionGenerationRef.current += 1;
    cancelActiveTranscription();
    cancelActiveRefinement();
    setBatchNotice(null);
    clearConfirmTimer();
    setConfirmNewSession(false);
    revokeAllUrls();
    setQueuedItems([]);
    setReviewPages([]);
    setActivePageIndex(0);
    setModelUsed(null);
    setErrorMessage(null);
    setDocumentTitle(`Anotações ${formatIsoDate()}`);
    setStage("upload");
  }, [
    cancelActiveRefinement,
    cancelActiveTranscription,
    clearConfirmTimer,
    revokeAllUrls,
  ]);

  const handleNewSessionClick = useCallback(() => {
    if (confirmNewSession) {
      handleNewSession();
      return;
    }

    setConfirmNewSession(true);
    clearConfirmTimer();
    confirmTimerRef.current = setTimeout(() => {
      setConfirmNewSession(false);
      confirmTimerRef.current = null;
    }, CONFIRM_RESET_TIMEOUT_MS);
  }, [clearConfirmTimer, confirmNewSession, handleNewSession]);

  const handleLoadDemoSample = useCallback(() => {
    sessionGenerationRef.current += 1;
    cancelActiveTranscription();
    cancelActiveRefinement();
    clearConfirmTimer();
    setConfirmNewSession(false);
    setBatchNotice(null);
    setErrorMessage(null);
    setQuotaFallbackReason(null);
    setIsQuotaModalOpen(false);
    setReviewPages(createDemoSamplePages());
    setActivePageIndex(0);
    setDocumentTitle(DEMO_SAMPLE_DOCUMENT_TITLE);
    setModelUsed(DEMO_SAMPLE_MODEL_LABEL);
    setStage("review");
  }, [cancelActiveRefinement, cancelActiveTranscription, clearConfirmTimer]);

  const handleSaveByokKey = useCallback(
    (key: string) => {
      cancelActiveTranscription();
      cancelActiveRefinement();
      setStage((prev) => (prev === "transcribing" ? "upload" : prev));
      saveByokApiKey(key);
      byokApiKeyRef.current = key;
      setIsQuotaModalOpen(false);
      setQuotaFallbackReason(null);
      setErrorMessage(null);
      setBatchNotice(
        "Chave pessoal ativada nesta sessão. Tente novamente a ação desejada.",
      );
    },
    [cancelActiveRefinement, cancelActiveTranscription],
  );

  const handleClearByokKey = useCallback(() => {
    cancelActiveTranscription();
    cancelActiveRefinement();
    setStage((prev) => (prev === "transcribing" ? "upload" : prev));
    clearByokApiKey();
    byokApiKeyRef.current = null;
    setIsQuotaModalOpen(false);
    setQuotaFallbackReason(null);
  }, [cancelActiveRefinement, cancelActiveTranscription]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const isReview = stage === "review";
  const hasExistingReview = reviewPages.length > 0;
  const hasRealReviewToProtect = reviewPages.some(
    (page) => !page.isDemoSample || page.refined?.wasManuallyEdited,
  );
  const hasUnsavedSession = shouldWarnBeforeUnload({
    queuedCount: queuedItems.length,
    reviewCount: hasRealReviewToProtect ? reviewPages.length : 0,
    stage,
  });
  const deferredReviewPages = useDeferredValue(reviewPages);
  const deferredDocumentTitle = useDeferredValue(documentTitle);

  useEffect(() => {
    if (!hasUnsavedSession) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedSession]);

  return (
    <>
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--fg-primary)] print:hidden">
        {/* Clean Sticky Frosted Studio Header */}
        <header className="glass-header sticky top-0 z-30 h-16 sm:h-14">
          <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
            {/* Left: Brand + Context (Pill Stepper on Home, Back + Document Title on Desktop Review) */}
            <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
              <BrandLogo />

              {!isReview ? (
                <nav
                  aria-label="Etapas do fluxo"
                  className="step-pill hidden md:inline-flex"
                >
                  <span
                    aria-current="step"
                    data-active="true"
                    className="step-pill-item"
                  >
                    <span
                      aria-hidden="true"
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] font-mono text-[11px] font-semibold text-[var(--btn-primary-fg)] shadow-[var(--btn-primary-shadow)]"
                    >
                      {stage === "transcribing" ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "1"
                      )}
                    </span>
                    <span>Páginas</span>
                    {queuedItems.length > 0 ? (
                      <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-[var(--accent)] tabular-nums">
                        {queuedItems.length}
                      </span>
                    ) : null}
                  </span>

                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]"
                    aria-hidden="true"
                  />

                  {hasExistingReview ? (
                    <button
                      type="button"
                      disabled={stage === "transcribing"}
                      onClick={handleResumeReview}
                      data-interactive="true"
                      className="step-pill-item font-medium text-[var(--fg-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span
                        aria-hidden="true"
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      >
                        <Check className="h-3 w-3" />
                      </span>
                      <span>Revisão & PDF</span>
                    </button>
                  ) : (
                    <span className="step-pill-item">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--bg-surface)]/75 font-mono text-[11px] font-medium text-[var(--fg-muted)]"
                      >
                        2
                      </span>
                      <span>Revisão & PDF</span>
                    </span>
                  )}
                </nav>
              ) : (
                <div className="hidden min-w-0 flex-1 items-center gap-3 border-l border-[var(--glass-border)] pl-4 lg:flex">
                  <button
                    type="button"
                    onClick={handleBackToQueue}
                    aria-label="Voltar ao lote de páginas"
                    className="btn-secondary min-h-9 shrink-0 px-3 py-1.5 text-xs"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lote</span>
                  </button>

                  <label
                    htmlFor="header-document-title-input"
                    className="sr-only"
                  >
                    Título do documento
                  </label>
                  <input
                    id="header-document-title-input"
                    type="text"
                    maxLength={120}
                    value={documentTitle}
                    onChange={(event) => setDocumentTitle(event.target.value)}
                    placeholder="Título do documento (usado no .md e PDF)"
                    className="min-h-9 min-w-0 max-w-md flex-1 rounded-xl border border-transparent bg-transparent px-3 py-1 font-serif text-base font-semibold text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] transition-colors hover:border-[var(--glass-border)] hover:bg-[var(--glass-surface-bg)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  />
                </div>
              )}
            </div>

            {/* Right Controls */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {publicDemo.enabled && byokApiKey ? (
                <div
                  title="Chave pessoal do Google AI Studio ativa apenas nesta aba"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] pl-2.5 pr-1 font-mono text-[11px] font-medium text-[var(--accent)]"
                >
                  <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Chave própria</span>
                  <button
                    type="button"
                    onClick={handleClearByokKey}
                    aria-label="Remover chave pessoal da sessão"
                    title="Remover chave pessoal desta aba"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[var(--accent)] transition-colors hover:bg-[var(--bg-surface)]/80"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              {!isReview ? (
                <div
                  role="group"
                  aria-label="Idioma da transcrição"
                  className="segmented-control font-mono text-xs"
                >
                  {(["pt-BR", "en"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      disabled={stage === "transcribing"}
                      data-active={locale === option ? "true" : undefined}
                      aria-pressed={locale === option}
                      onClick={() => setLocale(option)}
                      className="segmented-item min-h-10 px-2.5 py-1 sm:min-h-8"
                    >
                      {option === "pt-BR" ? "PT-BR" : "EN"}
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleBackToQueue}
                    aria-label="Voltar ao lote de páginas"
                    className="btn-secondary min-h-10 min-w-10 px-2.5 py-1.5 text-xs sm:min-h-9 sm:min-w-0 lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Lote</span>
                  </button>

                  <button
                    type="button"
                    data-confirming={confirmNewSession ? "true" : undefined}
                    onClick={handleNewSessionClick}
                    aria-label={
                      confirmNewSession
                        ? "Confirmar nova sessão e descartar alterações"
                        : "Iniciar nova sessão com outras fotos"
                    }
                    title={
                      confirmNewSession
                        ? "Clique novamente para confirmar"
                        : "Limpar sessão e iniciar com novas fotos"
                    }
                    className="btn-ghost-danger min-h-10 min-w-10 px-2 py-1.5 text-xs sm:min-h-9 sm:min-w-0 sm:px-2.5"
                  >
                    {confirmNewSession ? (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Confirmar?</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                        <span className="hidden md:inline">Nova sessão</span>
                      </>
                    )}
                  </button>

                  <span
                    role="status"
                    aria-live="polite"
                    className="sr-only"
                  >
                    {confirmNewSession
                      ? "Clique novamente em Confirmar para limpar a sessão e iniciar com novas fotos."
                      : ""}
                  </span>

                  <span
                    aria-hidden="true"
                    className="hidden h-5 w-px bg-[var(--border-subtle)] sm:block"
                  />
                </>
              )}

              <ThemeToggle />
            </div>
          </div>
        </header>

        {isReview ? (
          <ReviewStage
            pages={reviewPages}
            activePageIndex={activePageIndex}
            documentTitle={documentTitle}
            modelUsed={modelUsed}
            pageBreakBetweenPages={pageBreakBetweenPages}
            batchProgress={batchProgress}
            batchNotice={batchNotice}
            canOpenQuotaFallback={Boolean(
              publicDemo.enabled && quotaFallbackReason,
            )}
            onOpenQuotaFallback={() => setIsQuotaModalOpen(true)}
            onSelectPage={setActivePageIndex}
            onUpdatePageMarkdown={handleUpdatePageMarkdown}
            onSelectPageVersion={handleSelectPageVersion}
            onRestoreAiSnapshot={handleRestoreAiSnapshot}
            onRefinePage={handleRefinePage}
            onRefineBatch={handleRefineBatch}
            onCancelRefinement={cancelActiveRefinement}
            onDismissPageRefinementError={handleDismissPageRefinementError}
            onDismissBatchNotice={() => setBatchNotice(null)}
            onChangeDocumentTitle={setDocumentTitle}
            onTogglePageBreak={setPageBreakBetweenPages}
            onPrint={handlePrint}
          />
        ) : (
          <UploadStage
            items={queuedItems}
            publicDemo={publicDemo}
            existingReviewCount={reviewPages.length}
            isResizing={isResizing}
            resizingProgress={resizingProgress}
            isTranscribing={stage === "transcribing"}
            errorMessage={errorMessage}
            canOpenQuotaFallback={Boolean(
              publicDemo.enabled && quotaFallbackReason,
            )}
            onAddFiles={handleAddFiles}
            onMoveItem={handleMoveItem}
            onRemoveItem={handleRemoveItem}
            onClearAll={handleClearAll}
            onDismissError={() => setErrorMessage(null)}
            onTranscribe={handleTranscribe}
            onResumeReview={handleResumeReview}
            onLoadDemoSample={handleLoadDemoSample}
            onOpenQuotaFallback={() => setIsQuotaModalOpen(true)}
          />
        )}
      </div>

      {/* Turnstile Managed Container (montado continuamente quando configurado no modo público; visível somente se exigir interação) */}
      {publicDemo.enabled && publicDemo.turnstileSiteKey ? (
        <div
          aria-hidden={!isTurnstileInteractive}
          className={
            isTurnstileInteractive
              ? "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs print:hidden"
              : "pointer-events-none fixed bottom-4 right-4 z-50 opacity-0 print:hidden"
          }
        >
          <div
            role={isTurnstileInteractive ? "dialog" : undefined}
            aria-modal={isTurnstileInteractive ? "true" : undefined}
            aria-label={
              isTurnstileInteractive
                ? "Verificação de segurança anti-bot"
                : undefined
            }
            className={
              isTurnstileInteractive
                ? "w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
                : ""
            }
          >
            {isTurnstileInteractive ? (
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-serif text-base font-semibold text-[var(--fg-primary)]">
                      Verificação rápida
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--fg-secondary)]">
                      Confirme que você não é um robô para continuar.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    cancelActiveTranscription();
                    cancelActiveRefinement();
                    setStage((prev) => (prev === "transcribing" ? "upload" : prev));
                    setIsTurnstileInteractive(false);
                  }}
                  aria-label="Cancelar verificação de segurança"
                  className="btn-secondary h-8 w-8 shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            <div
              ref={turnstileContainerRef}
              className="flex min-h-[65px] items-center justify-center"
            />
          </div>
        </div>
      ) : null}

      {/* Plano B BYOK sob demanda (apenas no modo público em 429 ou chave pessoal recusada) */}
      {publicDemo.enabled ? (
        <QuotaFallbackModal
          open={isQuotaModalOpen}
          reason={quotaFallbackReason}
          githubRepoUrl={publicDemo.githubRepoUrl}
          hasActiveByokKey={Boolean(byokApiKey)}
          onClose={() => setIsQuotaModalOpen(false)}
          onTryDemoSample={handleLoadDemoSample}
          onSaveByokKey={handleSaveByokKey}
          onClearByokKey={handleClearByokKey}
        />
      ) : null}

      {/* Dedicated Printable A4 Document (only visible in @media print) */}
      {isReview ? (
        <PrintDocument
          title={deferredDocumentTitle}
          pages={deferredReviewPages}
          pageBreakBetweenPages={pageBreakBetweenPages}
        />
      ) : null}
    </>
  );
}
