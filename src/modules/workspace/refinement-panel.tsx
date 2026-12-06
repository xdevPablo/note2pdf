"use client";

import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  Info,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { InferenceConfidence } from "@/modules/transcription/types";
import type {
  BatchRefinementProgress,
  PageVersionKey,
  ReviewPageItem,
} from "./types";
import {
  getPendingRefinementPages,
  getRefinablePages,
} from "./workspace-utils";

const CONFIRM_OVERWRITE_TIMEOUT_MS = 4_000;

interface RefinementActionControlProps {
  currentPage: ReviewPageItem;
  pages: readonly ReviewPageItem[];
  batchProgress: BatchRefinementProgress | null;
  isRefiningAny: boolean;
  onRefineCurrentPage: () => void;
  onRefinePendingPages: () => void;
  onRefineAllPages: () => void;
  onCancelRefinement: () => void;
  compact?: boolean;
}

export function RefinementActionControl({
  currentPage,
  pages,
  batchProgress,
  isRefiningAny,
  onRefineCurrentPage,
  onRefinePendingPages,
  onRefineAllPages,
  onCancelRefinement,
  compact = false,
}: RefinementActionControlProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuAlign, setMenuAlign] = useState<"left" | "right">("right");
  const [confirmState, setConfirmState] = useState<{
    scope: "page" | "pending" | "all";
    pageId: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasMultiplePages = pages.length > 1;
  const pendingPages = getPendingRefinementPages(pages);
  const refinablePages = getRefinablePages(pages);
  const canRefineCurrent = currentPage.originalMarkdown.trim().length > 0;
  const currentNeedsConfirm = Boolean(currentPage.refined?.wasManuallyEdited);
  const pendingNeedsConfirm = pendingPages.some(
    (page) => page.refined?.wasManuallyEdited,
  );
  const allNeedsConfirm = refinablePages.some(
    (page) => page.refined?.wasManuallyEdited,
  );

  const isConfirmingPage =
    confirmState?.scope === "page" && confirmState.pageId === currentPage.id;
  const isConfirmingPending = confirmState?.scope === "pending";
  const isConfirmingAll = confirmState?.scope === "all";

  function clearConfirmTimer() {
    if (confirmTimerRef.current !== null) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
  }

  function armConfirmation(scope: "page" | "pending" | "all") {
    clearConfirmTimer();
    setConfirmState({ scope, pageId: currentPage.id });
    confirmTimerRef.current = setTimeout(() => {
      setConfirmState(null);
      confirmTimerRef.current = null;
    }, CONFIRM_OVERWRITE_TIMEOUT_MS);
  }

  useEffect(() => {
    return () => {
      clearConfirmTimer();
    };
  }, []);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsMenuOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

  function handleCurrentAction() {
    if (!canRefineCurrent || isRefiningAny) {
      return;
    }

    if (currentNeedsConfirm && !isConfirmingPage) {
      armConfirmation("page");
      return;
    }

    clearConfirmTimer();
    setConfirmState(null);
    setIsMenuOpen(false);
    onRefineCurrentPage();
  }

  function handlePendingAction() {
    if (pendingPages.length === 0 || isRefiningAny) {
      return;
    }

    if (pendingNeedsConfirm && !isConfirmingPending) {
      armConfirmation("pending");
      return;
    }

    clearConfirmTimer();
    setConfirmState(null);
    setIsMenuOpen(false);
    onRefinePendingPages();
  }

  function handleAllAction() {
    if (refinablePages.length === 0 || isRefiningAny) {
      return;
    }

    if (allNeedsConfirm && !isConfirmingAll) {
      armConfirmation("all");
      return;
    }

    clearConfirmTimer();
    setConfirmState(null);
    setIsMenuOpen(false);
    onRefineAllPages();
  }

  const controlHeight = compact ? "min-h-11" : "h-8";

  if (currentPage.isDemoSample) {
    return (
      <span
        title="Exemplo offline pronto: alterne entre Original e Revisada para explorar a revisão contextual sem usar cota."
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 font-mono text-[11px] font-medium text-[var(--accent)] ${controlHeight}`}
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Exemplo pronto</span>
      </span>
    );
  }

  if (batchProgress !== null) {
    const activeStep = Math.min(batchProgress.completed + 1, batchProgress.total);
    const batchRatio =
      batchProgress.total > 0
        ? Math.max(0.12, Math.min(1, batchProgress.completed / batchProgress.total))
        : 0.12;
    return (
      <div
        className={`animate-fade-swap inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] pl-2.5 pr-1 text-xs font-medium text-[var(--accent)] shadow-[var(--shadow-control)] ${controlHeight}`}
      >
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span className="whitespace-nowrap font-mono tabular-nums">
          {activeStep}/{batchProgress.total}
        </span>
        <span
          aria-hidden="true"
          className="hidden h-1.5 w-10 overflow-hidden rounded-full bg-[var(--bg-surface)]/80 sm:inline-block"
        >
          <span
            className="block h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-300"
            style={{ transform: `scaleX(${batchRatio})` }}
          />
        </span>
        <button
          type="button"
          onClick={onCancelRefinement}
          aria-label="Cancelar revisão em lote"
          title="Cancelar revisão em lote"
          className={[
            "inline-flex items-center justify-center rounded-lg text-[var(--accent)] transition-colors hover:bg-[var(--bg-surface)]/80",
            compact ? "h-9 w-9" : "h-6 w-6",
          ].join(" ")}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (isRefiningAny) {
    return (
      <div
        className={`animate-fade-swap inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] pl-2.5 pr-1 text-xs font-medium text-[var(--accent)] shadow-[var(--shadow-control)] ${controlHeight}`}
      >
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span className="whitespace-nowrap">Revisando</span>
        <button
          type="button"
          onClick={onCancelRefinement}
          aria-label="Cancelar revisão com IA"
          title="Cancelar revisão com IA"
          className={[
            "inline-flex items-center justify-center rounded-lg text-[var(--accent)] transition-colors hover:bg-[var(--bg-surface)]/80",
            compact ? "h-9 w-9" : "h-6 w-6",
          ].join(" ")}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const primaryLabel = isConfirmingPage ? "Substituir?" : "Revisar IA";
  const primaryTitle = !canRefineCurrent
    ? "Adicione texto na página antes de revisar com IA"
    : isConfirmingPage
      ? "Clique novamente para substituir suas edições manuais na versão revisada"
      : currentPage.refined
        ? "Re-revisar página atual com IA a partir da transcrição original"
        : "Estimar [ilegível] e estruturar Markdown da página atual com IA";

  if (!hasMultiplePages) {
    return (
      <button
        type="button"
        disabled={!canRefineCurrent}
        onClick={handleCurrentAction}
        title={primaryTitle}
        className={[
          "shrink-0 whitespace-nowrap px-3 text-xs",
          controlHeight,
          isConfirmingPage
            ? "inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] font-semibold text-[var(--warning-fg)] transition-colors hover:bg-[var(--warning-bg-hover)]"
            : "btn-secondary",
        ].join(" ")}
      >
        {isConfirmingPage ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Sparkles
            className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
            aria-hidden="true"
          />
        )}
        <span>{primaryLabel}</span>
      </button>
    );
  }

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0 items-center">
      <div
        className={[
          "inline-flex shrink-0 items-stretch overflow-hidden rounded-xl border backdrop-blur-md transition-colors duration-150",
          isConfirmingPage
            ? "border-[var(--warning-border)] bg-[var(--warning-bg)] shadow-[var(--shadow-control)]"
            : "border-[var(--btn-secondary-border)] bg-[var(--btn-secondary-bg)] shadow-[var(--btn-secondary-shadow)] hover:border-[var(--btn-secondary-hover-border)]",
          controlHeight,
        ].join(" ")}
      >
        <button
          type="button"
          disabled={!canRefineCurrent}
          onClick={handleCurrentAction}
          title={primaryTitle}
          className={[
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45",
            isConfirmingPage
              ? "font-semibold text-[var(--warning-fg)] hover:bg-[var(--warning-bg-hover)]"
              : "text-[var(--fg-primary)] hover:bg-[var(--btn-secondary-hover-bg)]",
          ].join(" ")}
        >
          {isConfirmingPage ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
          )}
          <span>{primaryLabel}</span>
        </button>

        <span
          aria-hidden="true"
          className="my-1.5 w-px bg-[var(--border-subtle)]"
        />

        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          aria-label="Opções de revisão contextual com IA"
          title="Opções de revisão com IA (página atual ou lote)"
          onClick={() => {
            if (!isMenuOpen) {
              const rect = containerRef.current?.getBoundingClientRect();
              setMenuAlign(rect && rect.right < 272 ? "left" : "right");
            }
            setIsMenuOpen((prev) => !prev);
          }}
          className={[
            "inline-flex shrink-0 items-center justify-center text-[var(--fg-secondary)] transition-colors hover:bg-[var(--btn-secondary-hover-bg)] hover:text-[var(--fg-primary)]",
            compact ? "w-10" : "w-7",
            isMenuOpen
              ? "bg-[var(--btn-secondary-hover-bg)] text-[var(--fg-primary)]"
              : "",
          ].join(" ")}
        >
          <ChevronDown
            className={[
              "h-3.5 w-3.5 transition-transform duration-150",
              isMenuOpen ? "rotate-180" : "",
            ].join(" ")}
            aria-hidden="true"
          />
        </button>
      </div>

      {isMenuOpen ? (
        <div
          role="menu"
          aria-label="Ações de revisão com IA"
          className={[
            "popover-panel animate-popover-enter absolute top-full z-40 mt-2 w-64 max-w-[calc(100vw-1.5rem)] p-1.5",
            menuAlign === "left"
              ? "left-0 origin-top-left"
              : "right-0 origin-top-right",
          ].join(" ")}
        >
          <button
            type="button"
            role="menuitem"
            disabled={!canRefineCurrent}
            onClick={handleCurrentAction}
            className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span
              className={[
                "font-medium",
                isConfirmingPage
                  ? "text-[var(--warning-fg)]"
                  : "text-[var(--fg-primary)]",
              ].join(" ")}
            >
              {isConfirmingPage
                ? "Confirmar substituição da pág. atual?"
                : currentPage.refined
                  ? `Re-revisar página ${String(currentPage.pageNumber).padStart(2, "0")}`
                  : `Revisar página ${String(currentPage.pageNumber).padStart(2, "0")}`}
            </span>
            <span className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
              Estima [ilegível] e organiza Markdown
            </span>
          </button>

          {pendingPages.length > 0 ? (
            <button
              type="button"
              role="menuitem"
              onClick={handlePendingAction}
              className="mt-0.5 flex w-full flex-col items-start rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-elevated)]"
            >
              <span
                className={[
                  "font-medium tabular-nums",
                  isConfirmingPending
                    ? "text-[var(--warning-fg)]"
                    : "text-[var(--fg-primary)]",
                ].join(" ")}
              >
                {isConfirmingPending
                  ? `Confirmar sobrescrita (${pendingPages.length})?`
                  : `Revisar pendentes (${pendingPages.length})`}
              </span>
              <span className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                Processa 1 por vez (sem revisão ou com erro)
              </span>
            </button>
          ) : null}

          {refinablePages.length > 0 &&
          pendingPages.length < refinablePages.length ? (
            <button
              type="button"
              role="menuitem"
              onClick={handleAllAction}
              className="mt-0.5 flex w-full flex-col items-start rounded-lg border-t border-[var(--border-subtle)] px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-elevated)]"
            >
              <span
                className={[
                  "font-medium tabular-nums",
                  isConfirmingAll
                    ? "text-[var(--warning-fg)]"
                    : "text-[var(--fg-primary)]",
                ].join(" ")}
              >
                {isConfirmingAll
                  ? `Confirmar re-revisão do lote (${refinablePages.length})?`
                  : `Re-revisar todo o lote (${refinablePages.length})`}
              </span>
              <span className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                Refaz a revisão IA a partir da versão original
              </span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface PageVersionToggleProps {
  activeVersion: PageVersionKey;
  wasManuallyEdited: boolean;
  disabled?: boolean;
  onChangeVersion: (version: PageVersionKey) => void;
}

export function PageVersionToggle({
  activeVersion,
  wasManuallyEdited,
  disabled = false,
  onChangeVersion,
}: PageVersionToggleProps) {
  return (
    <div
      role="group"
      aria-label="Versão ativa desta página"
      className="segmented-control text-[11px]"
    >
      <button
        type="button"
        disabled={disabled}
        data-active={activeVersion === "original" ? "true" : undefined}
        aria-pressed={activeVersion === "original"}
        onClick={() => onChangeVersion("original")}
        className="segmented-item min-h-8 px-2 py-0.5 lg:min-h-6"
      >
        Original
      </button>
      <button
        type="button"
        disabled={disabled}
        data-active={activeVersion === "refined" ? "true" : undefined}
        aria-pressed={activeVersion === "refined"}
        aria-label={
          wasManuallyEdited
            ? "Versão revisada por IA (editada manualmente)"
            : "Versão revisada por IA"
        }
        onClick={() => onChangeVersion("refined")}
        className="segmented-item min-h-8 px-2 py-0.5 lg:min-h-6"
      >
        <span>Revisada</span>
        <span
          aria-hidden="true"
          className={[
            "h-1.5 w-1.5 rounded-full transition-colors duration-150",
            wasManuallyEdited
              ? "bg-[var(--warning-dot)]"
              : "bg-[var(--accent)]",
          ].join(" ")}
        />
      </button>
    </div>
  );
}

function getConfidenceBadge(confidence: InferenceConfidence): {
  label: string;
  className: string;
} {
  switch (confidence) {
    case "high":
      return {
        label: "alta",
        className:
          "border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]",
      };
    case "low":
      return {
        label: "conferir",
        className:
          "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-fg)]",
      };
    default:
      return {
        label: "média",
        className:
          "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]",
      };
  }
}

interface RefinementSummaryBarProps {
  page: ReviewPageItem;
  batchNotice: string | null;
  isRefiningAny: boolean;
  canOpenQuotaFallback?: boolean;
  onOpenQuotaFallback?: () => void;
  onDismissPageError: () => void;
  onDismissBatchNotice: () => void;
  onRetryPageRefinement: () => void;
  onRestoreSnapshot: () => void;
}

export function RefinementSummaryBar({
  page,
  batchNotice,
  isRefiningAny,
  canOpenQuotaFallback = false,
  onOpenQuotaFallback,
  onDismissPageError,
  onDismissBatchNotice,
  onRetryPageRefinement,
  onRestoreSnapshot,
}: RefinementSummaryBarProps) {
  const [expandedPageId, setExpandedPageId] = useState<string | null>(null);
  const isExpanded = expandedPageId === page.id;

  const refined = page.refined;
  const hasPageError = page.refinementError !== null;

  if (!hasPageError && !batchNotice && !refined) {
    return null;
  }

  const inferenceCount = refined?.inferences.length ?? 0;
  const structureCount = refined?.structureChanges.length ?? 0;

  const compactMetrics = [
    inferenceCount > 0
      ? `${inferenceCount} ${inferenceCount === 1 ? "estimado" : "estimados"}`
      : null,
    structureCount > 0
      ? `${structureCount} ${structureCount === 1 ? "ajuste" : "ajustes"}`
      : null,
  ]
    .filter((item): item is string => item !== null)
    .join(" · ");

  return (
    <div className="shrink-0">
      {hasPageError ? (
        <div
          role="alert"
          className="status-banner-strip status-tone-danger animate-banner-enter flex flex-wrap items-center justify-between gap-2 py-2 pl-5 pr-4 text-xs"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 break-words leading-snug text-[var(--danger)]">
              {page.refinementError}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {canOpenQuotaFallback && onOpenQuotaFallback ? (
              <button
                type="button"
                onClick={onOpenQuotaFallback}
                className="btn-secondary border-[var(--accent-border)] px-2 py-1 text-xs font-semibold text-[var(--accent)]"
              >
                Ver opções
              </button>
            ) : null}
            <button
              type="button"
              disabled={isRefiningAny}
              onClick={onRetryPageRefinement}
              className="btn-secondary border-[var(--danger-border)] px-2 py-1 text-xs text-[var(--danger)]"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={onDismissPageError}
              aria-label="Dispensar erro de revisão"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--danger)] transition-colors hover:bg-[var(--bg-surface)]/70"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {batchNotice && !hasPageError ? (
        <div
          role="status"
          aria-live="polite"
          className="status-banner-strip status-tone-info animate-banner-enter flex items-start justify-between gap-2 py-2 pl-5 pr-4 text-xs"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <Info
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 break-words leading-snug text-[var(--fg-primary)]">
              {batchNotice}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissBatchNotice}
            aria-label="Fechar aviso do lote"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--fg-secondary)] transition-colors hover:bg-[var(--bg-surface)]/70 hover:text-[var(--fg-primary)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {refined ? (
        <div className="border-y border-[var(--border-subtle)] bg-[var(--bg-elevated)]/85">
          <div className="flex items-center justify-between gap-2 px-5 py-1.5 text-xs">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Sparkles
                className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              />
              <span
                key={`${page.id}-${page.activeVersion}`}
                className="animate-version-swap truncate text-[var(--fg-secondary)]"
                title={refined.summary}
              >
                {page.activeVersion === "original" ? (
                  <>
                    <strong className="font-medium text-[var(--fg-primary)]">
                      Original ativa
                    </strong>
                    {compactMetrics ? ` · IA (${compactMetrics})` : " · revisão IA pronta"}
                  </>
                ) : compactMetrics ? (
                  <>
                    <strong className="font-medium text-[var(--fg-primary)]">
                      {compactMetrics}
                    </strong>
                    {` · ${refined.summary}`}
                  </>
                ) : (
                  refined.summary
                )}
              </span>
              {refined.wasManuallyEdited ? (
                <span className="hidden shrink-0 rounded border border-[var(--warning-border)] bg-[var(--warning-bg)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--warning-fg)] sm:inline-flex">
                  Editada
                </span>
              ) : null}
              {refined.isOutdatedRelativeToOriginal ? (
                <span className="hidden shrink-0 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--fg-secondary)] sm:inline-flex">
                  Original alterada
                </span>
              ) : null}
            </div>

            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() =>
                setExpandedPageId((prev) => (prev === page.id ? null : page.id))
              }
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-mono text-[11px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
            >
              <span>{isExpanded ? "Ocultar" : "Detalhes"}</span>
              <ChevronDown
                className={[
                  "h-3 w-3 transition-transform duration-150",
                  isExpanded ? "rotate-180" : "",
                ].join(" ")}
                aria-hidden="true"
              />
            </button>
          </div>

          <div
            data-open={isExpanded ? "true" : undefined}
            aria-hidden={!isExpanded}
            className="accordion-panel"
          >
            <div className="accordion-inner">
              <div className="max-h-52 space-y-3 overflow-y-auto border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3 text-xs">
                <p className="break-words text-[var(--fg-secondary)]">
                  {refined.summary}
                </p>

                {refined.inferences.length > 0 ? (
                  <div>
                    <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--fg-muted)]">
                      Termos estimados ({refined.inferences.length})
                    </p>
                    <ul className="space-y-1.5">
                      {refined.inferences.map((item, index) => {
                        const badge = getConfidenceBadge(item.confidence);
                        return (
                          <li
                            key={`${item.inferredText}-${index}`}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <code className="max-w-full break-words rounded border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                                {item.inferredText}
                              </code>
                              <span
                                className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              {item.context ? (
                                <span className="min-w-0 break-words text-[11px] text-[var(--fg-secondary)]">
                                  “{item.context}”
                                </span>
                              ) : null}
                            </div>
                            {item.reason ? (
                              <p className="mt-1 break-words text-[11px] text-[var(--fg-muted)]">
                                {item.reason}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {refined.structureChanges.length > 0 ? (
                  <div>
                    <p className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--fg-muted)]">
                      Ajustes de estrutura ({refined.structureChanges.length})
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--fg-secondary)]">
                      {refined.structureChanges.map((change, index) => (
                        <li key={`${change}-${index}`} className="break-words">
                          {change}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {refined.wasManuallyEdited || refined.isOutdatedRelativeToOriginal ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--fg-muted)]">
                      {refined.wasManuallyEdited ? (
                        <span>Editada manualmente após sugestão da IA.</span>
                      ) : null}
                      {refined.isOutdatedRelativeToOriginal ? (
                        <span>A versão original foi alterada após esta revisão.</span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      {refined.wasManuallyEdited ? (
                        <button
                          type="button"
                          tabIndex={isExpanded ? undefined : -1}
                          onClick={onRestoreSnapshot}
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Restaurar sugestão da IA
                        </button>
                      ) : null}
                      {refined.isOutdatedRelativeToOriginal &&
                      !page.isDemoSample ? (
                        <button
                          type="button"
                          tabIndex={isExpanded ? undefined : -1}
                          disabled={isRefiningAny}
                          onClick={onRetryPageRefinement}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Re-revisar agora
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
