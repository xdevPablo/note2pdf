"use client";

import {
  AlertTriangle,
  Check,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  Info,
  Loader2,
  Maximize2,
  Printer,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { PageThumbnailStrip } from "./page-thumbnail-strip";
import { EditorialMarkdown } from "./print-document";
import {
  PageVersionToggle,
  RefinementActionControl,
  RefinementSummaryBar,
} from "./refinement-panel";
import type {
  BatchRefinementProgress,
  PageVersionKey,
  ReviewPageItem,
} from "./types";
import {
  combineWorkspaceMarkdown,
  countActiveRefinedPages,
  countTotalIllegible,
  downloadMarkdownFile,
  findNextIllegiblePageIndex,
} from "./workspace-utils";

type DesktopViewMode = "split" | "edit" | "document";
type MobileTab = "photo" | "edit" | "preview";
type MobilePreviewScope = "page" | "document";
type ZoomMode = "fit" | "custom";
type CopyState = "idle" | "copied" | "error";

const MIN_ZOOM = 50;
const MAX_ZOOM = 250;
const ZOOM_STEP = 25;

interface ConsolidatedDocumentBodyProps {
  pages: readonly ReviewPageItem[];
  combinedMarkdown: string;
  pageBreakBetweenPages: boolean;
}

function ConsolidatedDocumentBody({
  pages,
  combinedMarkdown,
  pageBreakBetweenPages,
}: ConsolidatedDocumentBodyProps) {
  if (!pageBreakBetweenPages) {
    return <EditorialMarkdown content={combinedMarkdown} />;
  }

  return (
    <div className="space-y-8">
      {pages.map((page, index) => (
        <div
          key={page.id}
          className={
            index > 0
              ? "border-t border-dashed border-[var(--border-strong)] pt-6"
              : ""
          }
        >
          <p className="mb-3 break-words font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--fg-secondary)] tabular-nums">
            Página {String(page.pageNumber).padStart(2, "0")} · {page.fileName}
          </p>
          <EditorialMarkdown content={page.markdown} />
        </div>
      ))}
    </div>
  );
}

interface ReviewStageProps {
  pages: readonly ReviewPageItem[];
  activePageIndex: number;
  documentTitle: string;
  modelUsed: string | null;
  pageBreakBetweenPages: boolean;
  batchProgress: BatchRefinementProgress | null;
  batchNotice: string | null;
  canOpenQuotaFallback?: boolean;
  onOpenQuotaFallback?: () => void;
  onSelectPage: (index: number) => void;
  onUpdatePageMarkdown: (pageIndex: number, nextMarkdown: string) => void;
  onSelectPageVersion: (pageIndex: number, version: PageVersionKey) => void;
  onRestoreAiSnapshot: (pageIndex: number) => void;
  onRefinePage: (pageIndex: number) => void;
  onRefineBatch: (scope: "pending" | "all") => void;
  onCancelRefinement: () => void;
  onDismissPageRefinementError: (pageId: string) => void;
  onDismissBatchNotice: () => void;
  onChangeDocumentTitle: (nextTitle: string) => void;
  onTogglePageBreak: (enabled: boolean) => void;
  onPrint: () => void;
}

export function ReviewStage({
  pages,
  activePageIndex,
  documentTitle,
  modelUsed,
  pageBreakBetweenPages,
  batchProgress,
  batchNotice,
  canOpenQuotaFallback = false,
  onOpenQuotaFallback,
  onSelectPage,
  onUpdatePageMarkdown,
  onSelectPageVersion,
  onRestoreAiSnapshot,
  onRefinePage,
  onRefineBatch,
  onCancelRefinement,
  onDismissPageRefinementError,
  onDismissBatchNotice,
  onChangeDocumentTitle,
  onTogglePageBreak,
  onPrint,
}: ReviewStageProps) {
  const [desktopMode, setDesktopMode] = useState<DesktopViewMode>("split");
  const [mobileTab, setMobileTab] = useState<MobileTab>("edit");
  const [mobilePreviewScope, setMobilePreviewScope] =
    useState<MobilePreviewScope>("page");
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [downloadedName, setDownloadedName] = useState<string | null>(null);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const safeIndex = Math.min(
    Math.max(0, activePageIndex),
    Math.max(0, pages.length - 1),
  );
  const currentPage = pages[safeIndex];
  const totalIllegible = countTotalIllegible(pages);
  const combinedMarkdown = combineWorkspaceMarkdown(pages);

  const deferredPageMarkdown = useDeferredValue(currentPage?.markdown ?? "");
  const deferredCombinedMarkdown = useDeferredValue(combinedMarkdown);
  const deferredPages = useDeferredValue(pages);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      if (downloadTimerRef.current !== null) {
        clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  // Alt+ArrowLeft / Alt+ArrowRight navigates pages without clashing with text cursor
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!event.altKey || pages.length <= 1) {
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onSelectPage(Math.max(0, safeIndex - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        onSelectPage(Math.min(pages.length - 1, safeIndex + 1));
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSelectPage, pages.length, safeIndex]);

  if (!currentPage) {
    return null;
  }

  function handleZoomIn() {
    setZoomMode("custom");
    setZoomPercent((prev) => Math.min(MAX_ZOOM, prev + ZOOM_STEP));
  }

  function handleZoomOut() {
    setZoomMode("custom");
    setZoomPercent((prev) => Math.max(MIN_ZOOM, prev - ZOOM_STEP));
  }

  function handleZoomFit() {
    setZoomMode("fit");
    setZoomPercent(100);
  }

  function handleZoomActual() {
    setZoomMode("custom");
    setZoomPercent(100);
  }

  function handleJumpToIllegible() {
    const nextIndex = findNextIllegiblePageIndex(pages, safeIndex);
    if (nextIndex !== -1) {
      onSelectPage(nextIndex);
      if (desktopMode === "document") {
        setDesktopMode("split");
      }
    }
  }

  async function handleCopyMarkdown() {
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    try {
      await navigator.clipboard.writeText(combinedMarkdown);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }

    copyTimerRef.current = setTimeout(() => {
      setCopyState("idle");
      copyTimerRef.current = null;
    }, 2_200);
  }

  function handleDownloadMarkdown() {
    if (downloadTimerRef.current !== null) {
      clearTimeout(downloadTimerRef.current);
      downloadTimerRef.current = null;
    }

    const fileName = downloadMarkdownFile(combinedMarkdown, documentTitle);
    setDownloadedName(fileName);
    downloadTimerRef.current = setTimeout(() => {
      setDownloadedName(null);
      downloadTimerRef.current = null;
    }, 2_500);
  }

  const pageNumberLabel = String(currentPage.pageNumber).padStart(2, "0");
  const totalPagesLabel = String(pages.length).padStart(2, "0");
  const displayTitle = documentTitle.trim() || "Anotações transcritas";
  const isRefiningAny =
    batchProgress !== null ||
    pages.some((page) => page.refinementStatus === "refining");
  const isCurrentPageRefining = currentPage.refinementStatus === "refining";
  const activeRefinedCount = countActiveRefinedPages(pages);
  const batchProgressRatio =
    batchProgress !== null && batchProgress.total > 0
      ? Math.max(0.08, Math.min(1, batchProgress.completed / batchProgress.total))
      : null;

  return (
    <main className="animate-fade-swap flex min-h-[calc(100vh-64px)] flex-col sm:min-h-[calc(100vh-56px)] lg:h-[calc(100vh-56px)] lg:overflow-hidden">
      <h1 className="sr-only">Revisão da transcrição: {displayTitle}</h1>

      {/* Mobile Sub-Navigation: Page Status + AI Action + Thumbnail Strip + Mode Switcher */}
      <div className="glass-bar sticky top-16 z-20 border-b border-[var(--glass-border)] px-3 py-2 sm:top-14 lg:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-bg)] px-3 font-mono text-xs font-medium text-[var(--fg-primary)] tabular-nums">
            <span>
              Pág. {pageNumberLabel}/{totalPagesLabel}
            </span>
            {currentPage.illegibleCount > 0 ? (
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[var(--warning-dot)]"
              />
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <RefinementActionControl
              currentPage={currentPage}
              pages={pages}
              batchProgress={batchProgress}
              isRefiningAny={isRefiningAny}
              onRefineCurrentPage={() => onRefinePage(safeIndex)}
              onRefinePendingPages={() => onRefineBatch("pending")}
              onRefineAllPages={() => onRefineBatch("all")}
              onCancelRefinement={onCancelRefinement}
              compact
            />

            {totalIllegible > 0 ? (
              <button
                type="button"
                onClick={handleJumpToIllegible}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--warning-fg)] tabular-nums transition-colors hover:bg-[var(--warning-bg-hover)]"
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {totalIllegible} ileg.
              </button>
            ) : null}
          </div>
        </div>

        <PageThumbnailStrip
          pages={pages}
          safeIndex={safeIndex}
          onSelectPage={onSelectPage}
          variant="mobile"
        />

        <div
          role="group"
          aria-label="Alternar painel no mobile"
          className="segmented-control mt-2 grid w-full grid-cols-3"
        >
          {(
            [
              { id: "photo", label: "Foto" },
              { id: "edit", label: "Editar" },
              { id: "preview", label: "Prévia" },
            ] as const
          ).map((tab) => {
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-active={active ? "true" : undefined}
                aria-pressed={active}
                onClick={() => setMobileTab(tab.id)}
                className="segmented-item min-h-11 px-2 py-1.5 text-xs"
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-2 lg:divide-x lg:divide-[var(--border-subtle)]">
        {/* LEFT PANE: Original Notebook Photo Viewer + Thumbnail Strip */}
        <section
          aria-label="Foto original da página selecionada"
          className={[
            "animate-tab-enter flex min-w-0 flex-col bg-[var(--bg-inset)] lg:min-h-0",
            mobileTab === "photo" ? "flex" : "hidden lg:flex",
          ].join(" ")}
        >
          {/* Aligned Photo Topbar (h-12 on desktop) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 lg:h-12 lg:flex-nowrap lg:py-0">
            <div className="hidden min-w-0 items-center gap-2 lg:flex">
              <span className="shrink-0 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--fg-muted)]">
                Foto original
              </span>
              <span className="shrink-0 rounded-md border border-[var(--glass-border)] bg-[var(--glass-inset-bg)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--fg-primary)] tabular-nums">
                {pageNumberLabel}/{totalPagesLabel}
              </span>
            </div>

            {/* Single Unified Zoom Control (Zero Duplicate Labels) */}
            <div
              role="group"
              aria-label="Controle de zoom da imagem"
              className="segmented-control"
            >
              <button
                type="button"
                disabled={zoomMode === "custom" && zoomPercent <= MIN_ZOOM}
                onClick={handleZoomOut}
                aria-label="Diminuir zoom da imagem"
                className="segmented-item h-11 w-11 lg:h-8 lg:w-8"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleZoomActual}
                data-active={
                  zoomMode === "custom" && zoomPercent === 100
                    ? "true"
                    : undefined
                }
                aria-pressed={zoomMode === "custom" && zoomPercent === 100}
                aria-label={
                  zoomMode === "fit"
                    ? "Ajustado à tela. Clique para ver em 100%"
                    : `Zoom atual em ${zoomPercent}%. Clique para redefinir em 100%`
                }
                title="Definir zoom em 100%"
                className="segmented-item min-h-11 min-w-14 px-2 font-mono text-xs tabular-nums lg:min-h-8"
              >
                {zoomMode === "fit" ? "Ajustar" : `${zoomPercent}%`}
              </button>

              <button
                type="button"
                disabled={zoomMode === "custom" && zoomPercent >= MAX_ZOOM}
                onClick={handleZoomIn}
                aria-label="Aumentar zoom da imagem"
                className="segmented-item h-11 w-11 lg:h-8 lg:w-8"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <span
                aria-hidden="true"
                className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]"
              />

              {zoomMode === "fit" ? (
                <button
                  type="button"
                  onClick={handleZoomActual}
                  aria-label="Ver imagem em 100% da largura"
                  className="segmented-item min-h-11 px-2.5 font-mono text-xs tabular-nums lg:min-h-8"
                >
                  100%
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleZoomFit}
                  aria-label="Ajustar página à tela"
                  className="segmented-item min-h-11 px-2.5 text-xs lg:min-h-8"
                >
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                  Ajustar
                </button>
              )}
            </div>
          </div>

          {/* Photo Scrollable Stage */}
          <div className="relative min-h-0 flex-1 overflow-auto p-4 sm:p-5">
            {!currentPage.previewUrl ? (
              <div
                key={`empty-${currentPage.id}`}
                className="animate-photo-swap flex h-full min-h-[280px] w-full items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/70 p-6 text-center text-sm text-[var(--fg-secondary)]"
              >
                Prévia da foto indisponível para esta página.
              </div>
            ) : zoomMode === "fit" ? (
              <div
                key={`fit-${currentPage.id}`}
                className="animate-photo-swap flex h-full min-h-[280px] w-full items-center justify-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentPage.previewUrl}
                  decoding="async"
                  alt={`Foto original da página ${currentPage.pageNumber}: ${currentPage.fileName}`}
                  className="h-auto max-h-full w-auto max-w-full rounded-xl border border-[var(--border-subtle)] bg-white object-contain shadow-[var(--shadow-card)]"
                />
              </div>
            ) : (
              <div
                key={`zoom-${currentPage.id}`}
                className={[
                  "animate-photo-swap flex min-h-full",
                  zoomPercent > 100
                    ? "items-start justify-start"
                    : "items-center justify-center",
                ].join(" ")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentPage.previewUrl}
                  decoding="async"
                  alt={`Foto original da página ${currentPage.pageNumber}: ${currentPage.fileName}`}
                  style={{ width: `${zoomPercent}%`, maxWidth: "none" }}
                  className="h-auto rounded-xl border border-[var(--border-subtle)] bg-white shadow-[var(--shadow-card)]"
                />
              </div>
            )}
          </div>

          {/* Compact Horizontal Thumbnail Strip (or Slim Footer on Single Page) */}
          <PageThumbnailStrip
            pages={pages}
            safeIndex={safeIndex}
            onSelectPage={onSelectPage}
            modelUsed={modelUsed}
            variant="desktop"
          />
        </section>

        {/* RIGHT PANE: Markdown Editor (Current Page) + Live Preview & Consolidated View */}
        <section
          aria-label="Revisão do Markdown e visualização do documento"
          className={[
            "flex min-w-0 flex-col bg-[var(--bg-surface)] lg:min-h-0",
            mobileTab !== "photo" ? "flex" : "hidden lg:flex",
          ].join(" ")}
        >
          {/* Mobile Document Title Input (on desktop, lives in global header for aligned topbars) */}
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 lg:hidden">
            <label htmlFor="mobile-document-title-input" className="sr-only">
              Título do documento
            </label>
            <input
              id="mobile-document-title-input"
              type="text"
              maxLength={120}
              value={documentTitle}
              onChange={(event) => onChangeDocumentTitle(event.target.value)}
              placeholder="Título do documento (usado no .md e PDF)"
              className="min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-serif text-base font-semibold text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            />
          </div>

          {/* Aligned Desktop Mode Switcher + AI Review + Illegible Status Bar (h-12) */}
          <div className="hidden h-12 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 lg:flex">
            <div
              role="group"
              aria-label="Modo de revisão do texto"
              className="segmented-control shrink-0"
            >
              <button
                type="button"
                data-active={desktopMode === "split" ? "true" : undefined}
                aria-pressed={desktopMode === "split"}
                onClick={() => setDesktopMode("split")}
                className="segmented-item min-h-8 px-2 py-1 text-xs xl:px-2.5"
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                Dividido
              </button>
              <button
                type="button"
                data-active={desktopMode === "edit" ? "true" : undefined}
                aria-pressed={desktopMode === "edit"}
                onClick={() => setDesktopMode("edit")}
                className="segmented-item min-h-8 px-2 py-1 text-xs xl:px-2.5"
              >
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                Editor
              </button>
              <button
                type="button"
                data-active={desktopMode === "document" ? "true" : undefined}
                aria-pressed={desktopMode === "document"}
                onClick={() => setDesktopMode("document")}
                className="segmented-item min-h-8 px-2 py-1 text-xs xl:px-2.5"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Documento
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 xl:gap-2">
              <RefinementActionControl
                currentPage={currentPage}
                pages={pages}
                batchProgress={batchProgress}
                isRefiningAny={isRefiningAny}
                onRefineCurrentPage={() => onRefinePage(safeIndex)}
                onRefinePendingPages={() => onRefineBatch("pending")}
                onRefineAllPages={() => onRefineBatch("all")}
                onCancelRefinement={onCancelRefinement}
              />

              {totalIllegible > 0 ? (
                <button
                  type="button"
                  onClick={handleJumpToIllegible}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--warning-fg)] tabular-nums transition-colors hover:bg-[var(--warning-bg-hover)]"
                  title="Ir para a próxima página com trecho [ilegível]"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {totalIllegible}{" "}
                    <span className="xl:hidden">ileg.</span>
                    <span className="hidden xl:inline">
                      {totalIllegible === 1 ? "ilegível" : "ilegíveis"}
                    </span>
                  </span>
                </button>
              ) : (
                <span className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--success-border)] bg-[var(--success-soft)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--success)]">
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="xl:hidden">OK</span>
                  <span className="hidden xl:inline">Sem pendências</span>
                </span>
              )}
            </div>
          </div>

          {/* Slim Fluid Progress Rail During AI Refinement */}
          {isRefiningAny ? (
            <div
              role="progressbar"
              aria-label={
                batchProgress !== null
                  ? `Progresso da revisão em lote: ${batchProgress.completed} de ${batchProgress.total}`
                  : "Revisão contextual com IA em andamento"
              }
              aria-valuenow={
                batchProgressRatio !== null
                  ? Math.round(batchProgressRatio * 100)
                  : undefined
              }
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-0.5 w-full shrink-0 overflow-hidden bg-[var(--accent-soft)]"
            >
              {batchProgressRatio !== null ? (
                <div
                  className="h-full w-full origin-left bg-[var(--accent)] transition-transform duration-300"
                  style={{ transform: `scaleX(${batchProgressRatio})` }}
                />
              ) : (
                <div className="progress-indeterminate-track h-full w-full">
                  <div className="progress-indeterminate-bar" />
                </div>
              )}
            </div>
          ) : null}

          {/* Mobile Preview Scope Switcher */}
          {mobileTab === "preview" ? (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 lg:hidden">
              <div
                role="group"
                aria-label="Escopo da prévia"
                className="segmented-control text-xs"
              >
                <button
                  type="button"
                  data-active={mobilePreviewScope === "page" ? "true" : undefined}
                  aria-pressed={mobilePreviewScope === "page"}
                  onClick={() => setMobilePreviewScope("page")}
                  className="segmented-item min-h-11 px-3 py-1"
                >
                  Página {pageNumberLabel}
                </button>
                <button
                  type="button"
                  data-active={
                    mobilePreviewScope === "document" ? "true" : undefined
                  }
                  aria-pressed={mobilePreviewScope === "document"}
                  onClick={() => setMobilePreviewScope("document")}
                  className="segmented-item min-h-11 px-3 py-1"
                >
                  Documento
                </button>
              </div>
              <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                Somente leitura
              </span>
            </div>
          ) : null}

          {/* Right Pane Content Area */}
          <div className="flex flex-1 flex-col lg:min-h-0 lg:overflow-hidden">
            {/* DESKTOP SPLIT / EDIT OR MOBILE EDIT */}
            <div
              className={[
                "animate-tab-enter flex flex-1 flex-col lg:min-h-0",
                desktopMode === "document" ? "lg:hidden" : "",
                mobileTab === "preview" ? "hidden lg:flex" : "flex",
              ].join(" ")}
            >
              {/* Current Page Markdown Editor */}
              <div
                className={[
                  "flex flex-col bg-[var(--editor-bg)]",
                  desktopMode === "split"
                    ? "min-h-[320px] flex-1 lg:min-h-0 lg:basis-[46%]"
                    : "min-h-[420px] flex-1 lg:min-h-0",
                ].join(" ")}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-1.5 pt-3">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="markdown-page-editor"
                      className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--fg-muted)]"
                    >
                      Markdown
                    </label>
                    {isCurrentPageRefining ? (
                      <span className="animate-fade-swap inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                        <Loader2
                          className="h-3 w-3 animate-spin"
                          aria-hidden="true"
                        />
                        Revisando com IA...
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    {currentPage.refined !== null ? (
                      <PageVersionToggle
                        activeVersion={currentPage.activeVersion}
                        wasManuallyEdited={
                          currentPage.refined.wasManuallyEdited
                        }
                        disabled={isCurrentPageRefining}
                        onChangeVersion={(version) =>
                          onSelectPageVersion(safeIndex, version)
                        }
                      />
                    ) : null}

                    {currentPage.illegibleCount > 0 && pages.length > 1 ? (
                      <span className="rounded-md border border-[var(--warning-border)]/70 bg-[var(--warning-bg)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--warning-fg)] tabular-nums">
                        {currentPage.illegibleCount} nesta pág.
                      </span>
                    ) : null}
                  </div>
                </div>

                <RefinementSummaryBar
                  page={currentPage}
                  batchNotice={batchNotice}
                  isRefiningAny={isRefiningAny}
                  canOpenQuotaFallback={canOpenQuotaFallback}
                  onOpenQuotaFallback={onOpenQuotaFallback}
                  onDismissPageError={() =>
                    onDismissPageRefinementError(currentPage.id)
                  }
                  onDismissBatchNotice={onDismissBatchNotice}
                  onRetryPageRefinement={() => onRefinePage(safeIndex)}
                  onRestoreSnapshot={() => onRestoreAiSnapshot(safeIndex)}
                />

                <textarea
                  id="markdown-page-editor"
                  value={currentPage.markdown}
                  readOnly={isCurrentPageRefining}
                  aria-busy={isCurrentPageRefining || undefined}
                  onChange={(event) =>
                    onUpdatePageMarkdown(safeIndex, event.target.value)
                  }
                  spellCheck={true}
                  placeholder="Edite o texto em Markdown desta página..."
                  className={[
                    "min-h-[280px] w-full flex-1 resize-none bg-[var(--editor-bg)] px-5 pb-4 pt-2 font-mono text-base leading-[1.7] text-[var(--fg-primary)] caret-[var(--accent)] placeholder:text-[var(--fg-muted)] transition-opacity duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] lg:min-h-0 lg:text-[14px]",
                    isCurrentPageRefining ? "opacity-60" : "",
                    currentPage.refined !== null
                      ? currentPage.activeVersion === "refined"
                        ? "animate-version-swap-refined"
                        : "animate-version-swap-original"
                      : "",
                  ].join(" ")}
                />
              </div>

              {/* Live Preview of Current Page (Desktop Split Mode — clean single hairline, zero nested card) */}
              {desktopMode === "split" ? (
                <div className="animate-tab-enter hidden flex-1 flex-col overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex lg:min-h-0 lg:basis-[54%]">
                  <div className="flex items-center justify-between gap-2 px-5 pb-1 pt-3">
                    <div className="flex items-center gap-1.5">
                      <Eye
                        className="h-3.5 w-3.5 text-[var(--fg-muted)]"
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--fg-muted)]">
                        Prévia formatada
                      </span>
                    </div>
                    {isCurrentPageRefining ? (
                      <span className="font-mono text-[11px] text-[var(--accent)]">
                        Atualizando...
                      </span>
                    ) : null}
                  </div>
                  <div className="relative flex-1 overflow-y-auto px-6 pb-6 pt-2">
                    {isCurrentPageRefining ? (
                      <div
                        aria-live="polite"
                        className="animate-banner-enter mb-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 p-3"
                      >
                        <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          <span>
                            Refinando termos [ilegível] e estrutura da página...
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className="mt-2.5 space-y-2"
                        >
                          <div className="skeleton-shimmer h-2.5 w-4/5 rounded-full" />
                          <div className="skeleton-shimmer h-2.5 w-3/5 rounded-full" />
                        </div>
                      </div>
                    ) : null}
                    <div
                      key={`preview-${currentPage.id}-${currentPage.activeVersion}`}
                      className={[
                        "animate-version-swap mx-auto max-w-[66ch] transition-opacity duration-200",
                        isCurrentPageRefining ? "opacity-50" : "",
                      ].join(" ")}
                    >
                      <EditorialMarkdown content={deferredPageMarkdown} />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* DESKTOP READ-ONLY CONSOLIDATED DOCUMENT VIEW (A4 Paper Sheet) */}
            {desktopMode === "document" ? (
              <div className="animate-tab-enter hidden flex-1 flex-col overflow-hidden bg-[var(--bg-inset)] lg:flex lg:min-h-0">
                <div className="flex h-10 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-5 text-xs">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--fg-secondary)] tabular-nums">
                    Documento consolidado · {pages.length}{" "}
                    {pages.length === 1 ? "página" : "páginas"}
                    {activeRefinedCount > 0
                      ? ` · ${activeRefinedCount}/${pages.length} IA`
                      : ""}
                  </span>

                    <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-xs text-[var(--fg-secondary)]">
                      <input
                        type="checkbox"
                        checked={pageBreakBetweenPages}
                        onChange={(event) => onTogglePageBreak(event.target.checked)}
                        className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                      />
                      Quebra de página no PDF
                    </label>
                  </div>

                  {batchNotice ? (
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

                <div className="flex-1 overflow-y-auto p-6">
                  <div className="paper-sheet mx-auto max-w-[72ch] rounded-xl p-8 sm:p-10">
                    <header className="mb-6 border-b border-[var(--border-subtle)] pb-3">
                      <h2 className="break-words font-serif text-2xl font-semibold text-[var(--fg-primary)]">
                        {displayTitle}
                      </h2>
                      <p className="mt-1 font-mono text-xs text-[var(--fg-secondary)] tabular-nums">
                        Prévia A4 · sempre impressa em papel branco com tinta
                        preta
                      </p>
                    </header>

                    <ConsolidatedDocumentBody
                      pages={deferredPages}
                      combinedMarkdown={deferredCombinedMarkdown}
                      pageBreakBetweenPages={pageBreakBetweenPages}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {/* MOBILE PREVIEW TAB (CURRENT PAGE OR CONSOLIDATED A4 DOCUMENT WITH FULL PARITY) */}
            {mobileTab === "preview" ? (
              <div className="animate-tab-enter flex-1 overflow-y-auto bg-[var(--bg-inset)] p-4 lg:hidden">
                {mobilePreviewScope === "page" ? (
                  <div
                    key="mobile-scope-page"
                    className="animate-tab-enter rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                  >
                    {isCurrentPageRefining ? (
                      <div
                        aria-live="polite"
                        className="animate-banner-enter mb-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 p-3"
                      >
                        <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Atualizando prévia com IA...</span>
                        </div>
                        <div aria-hidden="true" className="mt-2 space-y-2">
                          <div className="skeleton-shimmer h-2.5 w-4/5 rounded-full" />
                          <div className="skeleton-shimmer h-2.5 w-3/5 rounded-full" />
                        </div>
                      </div>
                    ) : null}
                    <div
                      key={`mobile-preview-${currentPage.id}-${currentPage.activeVersion}`}
                      className={[
                        "animate-version-swap transition-opacity duration-200",
                        isCurrentPageRefining ? "opacity-50" : "",
                      ].join(" ")}
                    >
                      <EditorialMarkdown content={deferredPageMarkdown} />
                    </div>
                  </div>
                ) : (
                  <div
                    key="mobile-scope-document"
                    className="paper-sheet animate-tab-enter rounded-xl p-5"
                  >
                    <header className="mb-4 border-b border-[var(--border-subtle)] pb-3">
                      <h2 className="break-words font-serif text-xl font-semibold text-[var(--fg-primary)]">
                        {displayTitle}
                      </h2>
                      {activeRefinedCount > 0 ? (
                        <p className="mt-1 font-mono text-[11px] text-[var(--fg-secondary)] tabular-nums">
                          {activeRefinedCount}/{pages.length} página(s) com
                          revisão IA ativa
                        </p>
                      ) : null}
                      <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-xs text-[var(--fg-secondary)]">
                        <input
                          type="checkbox"
                          checked={pageBreakBetweenPages}
                          onChange={(event) =>
                            onTogglePageBreak(event.target.checked)
                          }
                          className="h-4 w-4 accent-[var(--accent)]"
                        />
                        Quebra de página no PDF
                      </label>
                    </header>
                    <ConsolidatedDocumentBody
                      pages={deferredPages}
                      combinedMarkdown={deferredCombinedMarkdown}
                      pageBreakBetweenPages={pageBreakBetweenPages}
                    />
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Aligned Primary Export Action Footer (h-12 on desktop) */}
          <div className="glass-bar sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--glass-border)] px-4 py-2.5 lg:static lg:h-12 lg:flex-nowrap lg:border-[var(--border-subtle)] lg:bg-[var(--bg-surface)] lg:py-0 lg:backdrop-blur-none">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="btn-ghost min-h-11 shrink-0 px-3 py-1.5 text-xs lg:min-h-8"
              >
                {copyState === "copied" ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-[var(--success)]"
                      aria-hidden="true"
                    />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copiar MD
                  </>
                )}
              </button>

              <span
                role="status"
                aria-live="polite"
                title={downloadedName ? `Salvo: ${downloadedName}` : undefined}
                className={[
                  "min-w-0 truncate font-mono text-xs",
                  copyState === "error"
                    ? "text-[var(--danger)]"
                    : "text-[var(--success)]",
                ].join(" ")}
              >
                {copyState === "error" ? (
                  "Não foi possível copiar"
                ) : downloadedName ? (
                  `Salvo: ${downloadedName}`
                ) : copyState === "copied" ? (
                  <span className="sr-only">
                    Markdown copiado para a área de transferência.
                  </span>
                ) : null}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="btn-secondary min-h-11 px-3.5 py-1.5 text-xs lg:min-h-8"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Baixar .md
              </button>

              <button
                type="button"
                onClick={onPrint}
                className="btn-primary min-h-11 px-4 py-1.5 text-xs lg:min-h-8"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Imprimir / PDF
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
