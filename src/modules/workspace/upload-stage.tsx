"use client";

import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Check,
  FileDown,
  FileImage,
  GripVertical,
  ImagePlus,
  Images,
  Info,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  DEFAULT_LOCAL_CLIENT_CONFIG,
  formatPayloadLimitMb,
  type PublicDemoClientConfig,
} from "@/shared/public-demo";
import type { QueuedPageItem } from "./types";
import { formatBytes } from "./workspace-utils";

const CONFIRM_CLEAR_TIMEOUT_MS = 4_000;

interface UploadStageProps {
  items: readonly QueuedPageItem[];
  publicDemo?: PublicDemoClientConfig;
  existingReviewCount: number;
  isResizing: boolean;
  resizingProgress?: { current: number; total: number } | null;
  isTranscribing: boolean;
  errorMessage: string | null;
  canOpenQuotaFallback?: boolean;
  onAddFiles: (files: FileList | File[]) => void;
  onMoveItem: (fromIndex: number, toIndex: number) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onDismissError: () => void;
  onTranscribe: () => void;
  onResumeReview: () => void;
  onLoadDemoSample: () => void;
  onOpenQuotaFallback?: () => void;
}

export function UploadStage({
  items,
  publicDemo = DEFAULT_LOCAL_CLIENT_CONFIG,
  existingReviewCount,
  isResizing,
  resizingProgress = null,
  isTranscribing,
  errorMessage,
  canOpenQuotaFallback = false,
  onAddFiles,
  onMoveItem,
  onRemoveItem,
  onClearAll,
  onDismissError,
  onTranscribe,
  onResumeReview,
  onLoadDemoSample,
  onOpenQuotaFallback,
}: UploadStageProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const confirmClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [confirmClearQueue, setConfirmClearQueue] = useState(false);

  const maxFilesPerRequest = publicDemo.maxFilesPerRequest;
  const maxTotalPayloadBytes = publicDemo.maxTotalPayloadBytes;
  const maxPayloadLabel = formatPayloadLimitMb(maxTotalPayloadBytes);

  const totalSizeBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
  const totalOriginalBytes = items.reduce(
    (sum, item) => sum + item.originalSizeBytes,
    0,
  );
  const savedBytes = Math.max(0, totalOriginalBytes - totalSizeBytes);
  const payloadPercent = Math.min(
    100,
    Math.round((totalSizeBytes / maxTotalPayloadBytes) * 100),
  );
  const remainingSlots = maxFilesPerRequest - items.length;
  const isBusy = isResizing || isTranscribing;
  const canAddMore = !isBusy && remainingSlots > 0;
  const canTranscribe = items.length > 0 && !isBusy;
  const hasItems = items.length > 0;
  const resizingLabel =
    resizingProgress && resizingProgress.total > 1
      ? `Otimizando imagem ${Math.max(1, resizingProgress.current)} de ${resizingProgress.total}...`
      : "Otimizando imagem...";
  const resizingPercent =
    resizingProgress && resizingProgress.total > 0
      ? Math.min(
          100,
          Math.round((resizingProgress.current / resizingProgress.total) * 100),
        )
      : 0;
  const pendingSkeletonCount = isResizing
    ? Math.min(Math.max(1, resizingProgress?.total ?? 1), Math.max(1, remainingSlots))
    : 0;

  useEffect(() => {
    return () => {
      if (confirmClearTimerRef.current !== null) {
        clearTimeout(confirmClearTimerRef.current);
      }
    };
  }, []);

  function resetConfirmClear() {
    if (confirmClearTimerRef.current !== null) {
      clearTimeout(confirmClearTimerRef.current);
      confirmClearTimerRef.current = null;
    }
    setConfirmClearQueue(false);
  }

  function handleClearQueueClick() {
    if (isBusy) {
      return;
    }

    if (confirmClearQueue) {
      resetConfirmClear();
      onClearAll();
      return;
    }

    setConfirmClearQueue(true);
    if (confirmClearTimerRef.current !== null) {
      clearTimeout(confirmClearTimerRef.current);
    }
    confirmClearTimerRef.current = setTimeout(() => {
      setConfirmClearQueue(false);
      confirmClearTimerRef.current = null;
    }, CONFIRM_CLEAR_TIMEOUT_MS);
  }

  function openFilePicker() {
    if (canAddMore) {
      fileInputRef.current?.click();
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files;
    if (selected && selected.length > 0) {
      resetConfirmClear();
      onAddFiles(selected);
    }
    event.target.value = "";
  }

  function handleDropzoneDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (canAddMore) {
      setIsDraggingFiles(true);
    }
  }

  function handleDropzoneDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDraggingFiles(false);
    }
  }

  function handleDropzoneDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDraggingFiles(false);
    if (!canAddMore) {
      return;
    }
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      resetConfirmClear();
      onAddFiles(event.dataTransfer.files);
    }
  }

  function handleCardDragStart(index: number) {
    if (isBusy) {
      return;
    }
    setDraggedIndex(index);
  }

  function handleCardDragOver(event: DragEvent<HTMLLIElement>, index: number) {
    event.preventDefault();
    if (draggedIndex !== null && draggedIndex !== index) {
      setDragOverIndex(index);
    }
  }

  function handleCardDrop(event: DragEvent<HTMLLIElement>, targetIndex: number) {
    event.preventDefault();
    if (draggedIndex !== null && draggedIndex !== targetIndex) {
      onMoveItem(draggedIndex, targetIndex);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  function handleCardDragEnd() {
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  const fileInput = (
    <input
      ref={fileInputRef}
      id={inputId}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      disabled={!canAddMore}
      onChange={handleFileInputChange}
      className="sr-only"
      aria-label="Selecionar fotos das páginas do caderno"
    />
  );

  const errorBanner = errorMessage ? (
    <div
      role="alert"
      className="status-banner status-tone-danger animate-banner-enter mb-6 flex flex-col gap-3 py-3.5 pl-5 pr-4 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="status-icon-badge mt-0.5 h-7 w-7">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className="min-w-0 break-words pt-0.5 leading-snug text-[var(--danger)]">
          {errorMessage}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
        {canOpenQuotaFallback && onOpenQuotaFallback ? (
          <button
            type="button"
            onClick={onOpenQuotaFallback}
            className="btn-secondary min-h-11 border-[var(--accent-border)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] sm:min-h-9"
          >
            Ver opções
          </button>
        ) : null}
        {hasItems && !isBusy ? (
          <button
            type="button"
            onClick={onTranscribe}
            className="btn-secondary min-h-11 border-[var(--danger-border)] px-3 py-1.5 text-xs text-[var(--danger)] sm:min-h-9"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Tentar novamente
          </button>
        ) : null}
        <button
          type="button"
          onClick={onDismissError}
          aria-label="Fechar aviso de erro"
          className="btn-ghost-danger h-11 w-11 text-[var(--danger)] sm:h-9 sm:w-9"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  ) : null;

  const resumeReviewBanner =
    existingReviewCount > 0 ? (
      <div className="status-banner status-tone-info animate-banner-enter mb-6 flex flex-col gap-3 py-3 pl-5 pr-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="status-icon-badge h-7 w-7">
            <Info className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="min-w-0 text-sm text-[var(--fg-primary)]">
            Você já tem uma revisão pronta com{" "}
            <strong className="font-semibold tabular-nums">
              {existingReviewCount}{" "}
              {existingReviewCount === 1 ? "página" : "páginas"}
            </strong>
            .
          </p>
        </div>
        <button
          type="button"
          disabled={isTranscribing}
          onClick={onResumeReview}
          className="btn-secondary min-h-11 shrink-0 border-[var(--accent-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-hover)] sm:min-h-9"
        >
          Voltar à revisão
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    ) : null;

  /* Live announcements for image optimization & queue confirmation */
  const liveStatusRegion = (
    <span role="status" aria-live="polite" className="sr-only">
      {isResizing
        ? resizingLabel
        : confirmClearQueue
          ? "Clique novamente em Confirmar para limpar toda a fila de páginas."
          : ""}
    </span>
  );

  const publicPrivacyNotice = publicDemo.enabled ? (
    <p className="mt-4 flex items-start justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-3.5 py-2.5 text-left text-xs leading-relaxed text-[var(--fg-secondary)] sm:items-center sm:text-center">
      <ShieldAlert
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)] sm:mt-0"
        aria-hidden="true"
      />
      <span>
        Demo gratuita compartilhada: não envie documentos confidenciais ou dados
        pessoais sensíveis.
      </span>
    </p>
  ) : null;

  /* EMPTY / WELCOME STATE — Dropzone as inviting focal point + airy 3-step horizontal guide */
  if (!hasItems) {
    return (
      <main className="animate-surface-enter mx-auto w-full max-w-4xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:pt-14">
        {liveStatusRegion}
        {fileInput}

        <section className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--fg-secondary)] shadow-[var(--shadow-control)]">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
            />
            {publicDemo.enabled ? "Demo gratuita · " : ""}
            Até {maxFilesPerRequest} páginas por lote · compressão local
            automática
          </p>

          <h1 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-[var(--fg-primary)] sm:text-4xl">
            Do caderno manuscrito ao PDF limpo.
          </h1>

          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[var(--fg-secondary)] sm:text-base">
            Envie fotos das suas anotações, revise o texto lado a lado com o
            original e exporte em Markdown ou PDF formatado em A4.
          </p>
        </section>

        <div className="mt-7">
          {resumeReviewBanner}
          {errorBanner}
        </div>

        {/* Hero Dropzone */}
        <section aria-label="Adicionar páginas">
          <div
            onClick={openFilePicker}
            onDragOver={handleDropzoneDragOver}
            onDragLeave={handleDropzoneDragLeave}
            onDrop={handleDropzoneDrop}
            className={[
              "group rounded-2xl border-2 border-dashed p-8 shadow-[var(--shadow-card)] transition-colors duration-200 sm:p-12",
              canAddMore ? "cursor-pointer" : "cursor-not-allowed opacity-75",
              isDraggingFiles
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent)]",
            ].join(" ")}
          >
            <div className="mx-auto flex max-w-md flex-col items-center text-center">
              <div
                className={[
                  "flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--btn-primary-border)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] shadow-[var(--shadow-accent-tile)] transition-transform duration-200",
                  isDraggingFiles
                    ? "scale-105"
                    : "group-hover:scale-[1.03]",
                ].join(" ")}
              >
                {isResizing ? (
                  <Loader2
                    className="h-6 w-6 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ImagePlus className="h-6 w-6" aria-hidden="true" />
                )}
              </div>

              <h2 className="mt-5 font-serif text-xl font-semibold text-[var(--fg-primary)] sm:text-2xl">
                {isResizing
                  ? resizingLabel
                  : "Arraste as fotos das páginas aqui"}
              </h2>

              {isResizing ? (
                <div
                  className="mt-3 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[var(--bg-inset)]"
                  role="progressbar"
                  aria-label="Progresso da otimização de imagens"
                  aria-valuenow={
                    resizingProgress && resizingProgress.total > 1
                      ? resizingPercent
                      : undefined
                  }
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  {resizingProgress && resizingProgress.total > 1 ? (
                    <div
                      className="h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-200"
                      style={{ transform: `scaleX(${resizingPercent / 100})` }}
                    />
                  ) : (
                    <div className="progress-indeterminate-track h-full w-full rounded-full">
                      <div className="progress-indeterminate-bar" />
                    </div>
                  )}
                </div>
              ) : null}

              <p className="mt-2 text-sm text-[var(--fg-secondary)]">
                JPG, PNG ou WebP · até {maxFilesPerRequest} páginas (máx.{" "}
                {maxPayloadLabel} no total)
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={!canAddMore}
                  onClick={(event) => {
                    event.stopPropagation();
                    openFilePicker();
                  }}
                  className="btn-primary min-h-11 px-5 py-2.5 text-sm"
                >
                  <FileImage className="h-4 w-4" aria-hidden="true" />
                  Selecionar fotos do dispositivo
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(event) => {
                    event.stopPropagation();
                    onLoadDemoSample();
                  }}
                  className="btn-secondary min-h-11 px-4 py-2.5 text-sm"
                >
                  <BookOpen
                    className="h-4 w-4 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  Testar com exemplo
                </button>
              </div>

              <p className="mt-4 text-xs text-[var(--fg-muted)]">
                Redimensionamento automático até 1600px no navegador antes do
                envio.
              </p>
            </div>
          </div>

          {publicPrivacyNotice}
        </section>

        {/* Quiet 3-Step Horizontal Guide */}
        <section aria-label="Como funciona" className="mt-10">
          <ol className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <li className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-control)] transition-colors hover:border-[var(--border-strong)]">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <Images className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--fg-primary)]">
                Envie fotos em lote
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-secondary)]">
                Selecione de 1 a {maxFilesPerRequest} páginas. Cada foto é
                comprimida localmente antes de sair do dispositivo.
              </p>
            </li>

            <li className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-control)] transition-colors hover:border-[var(--border-strong)]">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <ArrowUpDown className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--fg-primary)]">
                Ajuste a ordem exata
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-secondary)]">
                Arraste as miniaturas ou use as setas para definir a sequência
                em que o documento será montado.
              </p>
            </li>

            <li className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-control)] transition-colors hover:border-[var(--border-strong)]">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileDown className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--fg-primary)]">
                Revise lado a lado e exporte
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-secondary)]">
                Compare a letra com o Markdown, corrija trechos{" "}
                <span className="illegible-mark">[ilegível]</span> e baixe em{" "}
                <code className="rounded bg-[var(--bg-inset)] px-1.5 py-0.5 font-mono text-xs text-[var(--fg-primary)]">
                  .md
                </code>{" "}
                ou PDF A4.
              </p>
            </li>
          </ol>
        </section>
      </main>
    );
  }

  /* POPULATED QUEUE STATE — Sticky control rail + spacious thumbnail grid */
  return (
    <main className="animate-fade-swap mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
      {liveStatusRegion}
      {fileInput}

      <section className="animate-surface-enter mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-[var(--fg-primary)] sm:text-[1.75rem]">
            Preparar lote de páginas
          </h1>
          <p className="mt-1 text-sm text-[var(--fg-secondary)]">
            Confira a ordem de leitura e inicie a transcrição quando estiver
            pronto.
          </p>
        </div>

        {existingReviewCount > 0 ? (
          <button
            type="button"
            disabled={isTranscribing}
            onClick={onResumeReview}
            className="btn-secondary min-h-11 self-start border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-hover)] sm:min-h-9 sm:self-auto"
          >
            Voltar à revisão ({existingReviewCount})
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </section>

      {errorBanner}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Sticky Control Rail */}
        <section
          aria-label="Adicionar páginas e iniciar transcrição"
          className="flex flex-col gap-4 lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4"
        >
          {/* Compact Add-More Dropzone */}
          <div
            onClick={openFilePicker}
            onDragOver={handleDropzoneDragOver}
            onDragLeave={handleDropzoneDragLeave}
            onDrop={handleDropzoneDrop}
            className={[
              "rounded-2xl border-2 border-dashed p-5 transition-colors duration-200",
              canAddMore ? "cursor-pointer" : "cursor-not-allowed opacity-75",
              isDraggingFiles
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent)]",
            ].join(" ")}
          >
            <div className="flex flex-col items-center text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                {isResizing ? (
                  <Loader2
                    className="h-5 w-5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ImagePlus className="h-5 w-5" aria-hidden="true" />
                )}
              </div>

              <h2 className="mt-3 font-serif text-lg font-medium text-[var(--fg-primary)]">
                {isResizing
                  ? resizingLabel
                  : remainingSlots > 0
                    ? "Adicionar mais fotos"
                    : `Limite de ${maxFilesPerRequest} páginas atingido`}
              </h2>

              {isResizing ? (
                <div
                  className="mt-2.5 h-1.5 w-full max-w-[200px] overflow-hidden rounded-full bg-[var(--bg-inset)]"
                  role="progressbar"
                  aria-label="Progresso da otimização de imagens"
                  aria-valuenow={
                    resizingProgress && resizingProgress.total > 1
                      ? resizingPercent
                      : undefined
                  }
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  {resizingProgress && resizingProgress.total > 1 ? (
                    <div
                      className="h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-200"
                      style={{ transform: `scaleX(${resizingPercent / 100})` }}
                    />
                  ) : (
                    <div className="progress-indeterminate-track h-full w-full rounded-full">
                      <div className="progress-indeterminate-bar" />
                    </div>
                  )}
                </div>
              ) : null}

              <p className="mt-1 text-xs text-[var(--fg-secondary)]">
                {remainingSlots > 0
                  ? `Restam ${remainingSlots} de ${maxFilesPerRequest} páginas · JPG, PNG ou WebP`
                  : "Remova uma página da fila para adicionar outra."}
              </p>

              <button
                type="button"
                disabled={!canAddMore}
                onClick={(event) => {
                  event.stopPropagation();
                  openFilePicker();
                }}
                className="btn-secondary mt-4 min-h-11 px-4 py-2 text-xs sm:min-h-9"
              >
                <FileImage className="h-3.5 w-3.5" aria-hidden="true" />
                Selecionar fotos
              </button>
            </div>
          </div>

          {/* Payload, Compression Telemetry & Desktop Primary CTA */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--fg-secondary)]">
                Lote pronto para envio
              </span>
              <span className="shrink-0 whitespace-nowrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--fg-primary)] tabular-nums">
                {items.length}/{maxFilesPerRequest} págs
              </span>
            </div>

            <div className="mt-2.5 flex items-baseline justify-between gap-2 text-xs">
              <span className="whitespace-nowrap font-mono font-semibold text-[var(--fg-primary)] tabular-nums">
                {formatBytes(totalSizeBytes)}{" "}
                <span className="font-normal text-[var(--fg-muted)]">
                  / {maxPayloadLabel}
                </span>
              </span>
              <span className="whitespace-nowrap font-mono text-[11px] text-[var(--fg-muted)] tabular-nums">
                {payloadPercent}%
              </span>
            </div>

            <div
              className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]"
              role="progressbar"
              aria-label={`Uso do limite total de ${maxPayloadLabel}`}
              aria-valuenow={payloadPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={[
                  "h-full w-full origin-left rounded-full transition-transform duration-200",
                  payloadPercent > 85
                    ? "bg-[var(--danger)]"
                    : "bg-[var(--accent)]",
                ].join(" ")}
                style={{ transform: `scaleX(${payloadPercent / 100})` }}
              />
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[var(--fg-secondary)]">
              {savedBytes > 0 ? (
                <>
                  Compressão local economizou{" "}
                  <strong className="font-mono font-semibold text-[var(--fg-primary)] tabular-nums">
                    {formatBytes(savedBytes)}
                  </strong>{" "}
                  ({formatBytes(totalOriginalBytes)} →{" "}
                  {formatBytes(totalSizeBytes)}).
                </>
              ) : (
                "Redimensionamento automático até 1600px para envio rápido e nítido."
              )}
            </p>

            {/* Desktop Primary CTA */}
            <div className="mt-5 hidden lg:block">
              <button
                type="button"
                disabled={!canTranscribe}
                onClick={onTranscribe}
                className="btn-primary min-h-11 w-full px-4 py-2.5 text-sm"
              >
                {isTranscribing ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Transcrevendo {items.length}{" "}
                    {items.length === 1 ? "página" : "páginas"}...
                  </>
                ) : (
                  <>
                    Transcrever {items.length}{" "}
                    {items.length === 1 ? "página" : "páginas"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>

            {publicDemo.enabled ? (
              <p className="mt-3 flex items-start gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] leading-relaxed text-[var(--fg-muted)]">
                <ShieldAlert
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Demo pública compartilhada: não envie documentos confidenciais
                  ou dados pessoais sensíveis.
                </span>
              </p>
            ) : null}
          </div>

          {isTranscribing ? (
            <div
              role="status"
              aria-live="polite"
              className="status-banner status-tone-info animate-banner-enter text-xs leading-relaxed"
            >
              <div className="flex items-start gap-3 py-3.5 pl-5 pr-4">
                <span className="status-icon-badge mt-0.5 h-7 w-7">
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[var(--accent-hover)]">
                    Transcrição em andamento ({items.length}{" "}
                    {items.length === 1 ? "página" : "páginas"})
                  </p>
                  <p className="mt-1 text-[var(--fg-secondary)]">
                    Preservando títulos, listas, tabelas e sinalizando trechos
                    duvidosos como{" "}
                    <span className="illegible-mark">[ilegível]</span>.
                  </p>
                  <div
                    aria-hidden="true"
                    className="progress-indeterminate-track mt-3 h-1.5 w-full rounded-full"
                  >
                    <div className="progress-indeterminate-bar" />
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        {/* Right Column: Reorderable Page Queue */}
        <section
          aria-label="Fila de páginas na ordem de leitura"
          className="lg:col-span-7 xl:col-span-8"
        >
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[var(--fg-primary)]">
                  Ordem das páginas ({items.length})
                </h2>
                <p className="mt-0.5 text-xs text-[var(--fg-secondary)]">
                  Arraste os cartões ou use as setas para ajustar a sequência.
                </p>
              </div>

              <button
                type="button"
                disabled={isBusy}
                data-confirming={confirmClearQueue ? "true" : undefined}
                onClick={handleClearQueueClick}
                aria-label={
                  confirmClearQueue
                    ? "Confirmar limpeza de todas as páginas da fila"
                    : "Limpar todas as páginas da fila"
                }
                className="btn-ghost-danger min-h-11 px-3 py-1.5 text-xs sm:min-h-9"
              >
                {confirmClearQueue ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Confirmar limpeza?
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Limpar fila
                  </>
                )}
              </button>
            </div>

            <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {items.map((item, index) => {
                const pageLabel = String(index + 1).padStart(2, "0");
                const isDragTarget = dragOverIndex === index;

                return (
                  <li
                    key={item.id}
                    draggable={!isBusy}
                    onDragStart={() => handleCardDragStart(index)}
                    onDragOver={(event) => handleCardDragOver(event, index)}
                    onDrop={(event) => handleCardDrop(event, index)}
                    onDragEnd={handleCardDragEnd}
                    className={[
                      "group flex flex-col overflow-hidden rounded-xl border bg-[var(--bg-surface)] shadow-[var(--shadow-control)] transition-all duration-150",
                      isDragTarget
                        ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/30"
                        : "border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card)]",
                    ].join(" ")}
                  >
                    {/* Thumbnail Stage */}
                    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-[var(--bg-inset)] p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        width={item.width}
                        height={item.height}
                        decoding="async"
                        alt={`Miniatura da página ${index + 1}: ${item.originalName}`}
                        className={[
                          "h-full w-full rounded-md object-contain transition-opacity duration-200",
                          isTranscribing ? "opacity-75" : "",
                        ].join(" ")}
                      />

                      {isTranscribing ? (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                        >
                          <div className="skeleton-shimmer h-full w-full opacity-30" />
                          <div className="progress-indeterminate-track absolute inset-x-0 bottom-0 h-1">
                            <div className="progress-indeterminate-bar" />
                          </div>
                        </div>
                      ) : null}

                      <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-slate-950/85 px-2 py-0.5 font-mono text-[11px] font-medium text-white ring-1 ring-white/15 backdrop-blur-xs tabular-nums">
                        <GripVertical
                          className="h-3 w-3 opacity-75"
                          aria-hidden="true"
                        />
                        Pág. {pageLabel}
                      </span>

                      {item.wasCompressed ? (
                        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)]/95 px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--fg-secondary)] ring-1 ring-[var(--border-subtle)] backdrop-blur-xs">
                          <Check
                            className="h-3 w-3 text-[var(--success)]"
                            aria-hidden="true"
                          />
                          Otimizada
                        </span>
                      ) : null}
                    </div>

                    {/* Metadata + Accessible Reorder & Remove Controls */}
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5">
                      <div className="min-w-0">
                        <p
                          className="truncate text-xs font-medium text-[var(--fg-primary)]"
                          title={item.originalName}
                        >
                          {item.originalName}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--fg-muted)] tabular-nums">
                          {formatBytes(item.sizeBytes)} · {item.width}×
                          {item.height}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy || index === 0}
                          onClick={() => onMoveItem(index, index - 1)}
                          aria-label={`Mover página ${index + 1} (${item.originalName}) para posição anterior`}
                          className="btn-secondary h-11 w-11 lg:h-9 lg:w-9"
                        >
                          <ArrowUp
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || index === items.length - 1}
                          onClick={() => onMoveItem(index, index + 1)}
                          aria-label={`Mover página ${index + 1} (${item.originalName}) para próxima posição`}
                          className="btn-secondary h-11 w-11 lg:h-9 lg:w-9"
                        >
                          <ArrowDown
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remover página ${index + 1} (${item.originalName})`}
                          className="btn-ghost-danger h-11 w-11 border border-[var(--btn-secondary-border)] bg-[var(--btn-secondary-bg)] shadow-[var(--btn-secondary-shadow)] lg:h-9 lg:w-9"
                        >
                          <Trash2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}

              {pendingSkeletonCount > 0
                ? Array.from({ length: pendingSkeletonCount }).map(
                    (_, skeletonIndex) => (
                      <li
                        key={`resizing-skeleton-${skeletonIndex}`}
                        aria-hidden="true"
                        className="animate-fade-swap flex flex-col overflow-hidden rounded-xl border border-dashed border-[var(--accent-border)] bg-[var(--bg-surface)]"
                      >
                        <div className="skeleton-shimmer aspect-[4/3] w-full" />
                        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-2.5">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="skeleton-shimmer h-3 w-3/4 rounded" />
                            <div className="skeleton-shimmer h-2.5 w-1/2 rounded" />
                          </div>
                          <div className="skeleton-shimmer h-7 w-16 rounded-lg" />
                        </div>
                      </li>
                    ),
                  )
                : null}
            </ol>
          </div>
        </section>
      </div>

      {/* Mobile Sticky Bottom Action Bar */}
      <div className="glass-bar fixed inset-x-0 bottom-0 z-20 border-t border-[var(--glass-border)] px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs font-semibold text-[var(--fg-primary)] tabular-nums">
              {items.length} / {maxFilesPerRequest}{" "}
              {items.length === 1 ? "página" : "páginas"}
            </p>
            <p className="font-mono text-[11px] text-[var(--fg-secondary)] tabular-nums">
              {formatBytes(totalSizeBytes)} de {maxPayloadLabel}
            </p>
          </div>
          <button
            type="button"
            disabled={!canTranscribe}
            onClick={onTranscribe}
            className="btn-primary min-h-11 shrink-0 px-4 py-2.5 text-sm"
          >
            {isTranscribing ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
                Transcrevendo...
              </>
            ) : (
              <>
                Transcrever
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </main>
  );
}
