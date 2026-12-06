"use client";

import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  FileImage,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef } from "react";
import type { ReviewPageItem } from "./types";

interface PageThumbnailStripProps {
  pages: readonly ReviewPageItem[];
  safeIndex: number;
  onSelectPage: (index: number) => void;
  modelUsed?: string | null;
  variant?: "desktop" | "mobile";
}

function buildThumbnailAriaLabel(
  page: ReviewPageItem,
  total: number,
  isSelected: boolean,
): string {
  const num = String(page.pageNumber).padStart(2, "0");
  const totalLabel = String(total).padStart(2, "0");
  const parts = [`Página ${num} de ${totalLabel}`, page.fileName];

  if (isSelected) {
    parts.push("selecionada");
  }
  if (page.refinementStatus === "refining") {
    parts.push("revisando com IA");
  } else if (page.refinementStatus === "error") {
    parts.push("erro na revisão IA");
  } else if (page.activeVersion === "refined" && page.refined !== null) {
    parts.push("revisão IA ativa");
  }
  if (page.illegibleCount > 0) {
    parts.push(
      `${page.illegibleCount} ${page.illegibleCount === 1 ? "trecho ilegível" : "trechos ilegíveis"}`,
    );
  }

  return parts.join(", ");
}

export function PageThumbnailStrip({
  pages,
  safeIndex,
  onSelectPage,
  modelUsed = null,
  variant = "desktop",
}: PageThumbnailStripProps) {
  const activeButtonRef = useRef<HTMLButtonElement>(null);
  const currentPage = pages[safeIndex];
  const hasMultiplePages = pages.length > 1;

  useEffect(() => {
    if (!hasMultiplePages) {
      return;
    }

    const activeEl = activeButtonRef.current;
    if (!activeEl || typeof activeEl.scrollIntoView !== "function") {
      return;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    activeEl.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      inline: "nearest",
      block: "nearest",
    });
  }, [hasMultiplePages, safeIndex]);

  if (!currentPage) {
    return null;
  }

  const pageNumberLabel = String(currentPage.pageNumber).padStart(2, "0");
  const totalPagesLabel = String(pages.length).padStart(2, "0");

  /* Compact single-page footer: avoids wasting vertical space when there is nothing to switch */
  if (!hasMultiplePages) {
    if (variant === "mobile") {
      return null;
    }

    return (
      <div className="flex h-12 items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs text-[var(--fg-secondary)]">
        <div className="flex min-w-0 items-center gap-2.5">
          {currentPage.previewUrl ? (
            <span className="inline-flex h-7 w-6 shrink-0 overflow-hidden rounded border border-[var(--glass-border)] bg-white shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentPage.previewUrl}
                alt=""
                decoding="async"
                className="h-full w-full object-cover"
              />
            </span>
          ) : null}
          <span
            className="min-w-0 truncate font-mono text-[11px] tabular-nums"
            title={currentPage.fileName}
          >
            Pág. {pageNumberLabel}/{totalPagesLabel} · {currentPage.fileName}
          </span>
        </div>

        {modelUsed ? (
          <span className="hidden shrink-0 font-mono text-[11px] text-[var(--fg-muted)] lg:inline">
            {modelUsed}
          </span>
        ) : null}
      </div>
    );
  }

  const thumbDimensions =
    variant === "mobile" ? "h-12 w-[42px]" : "h-[52px] w-[46px]";

  const thumbnailList = (
    <div
      role="region"
      aria-label="Seleção e miniaturas das páginas"
      className="thumb-strip-scroll flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-1.5 pb-1 pt-1.5"
    >
      {pages.map((page, index) => {
        const isSelected = index === safeIndex;
        const numLabel = String(page.pageNumber).padStart(2, "0");
        const isRefining = page.refinementStatus === "refining";
        const isError = page.refinementStatus === "error";
        const isRefinedActive =
          !isRefining &&
          !isError &&
          page.activeVersion === "refined" &&
          page.refined !== null;

        return (
          <button
            key={page.id}
            ref={isSelected ? activeButtonRef : undefined}
            type="button"
            data-active={isSelected ? "true" : undefined}
            aria-current={isSelected ? "page" : undefined}
            aria-label={buildThumbnailAriaLabel(page, pages.length, isSelected)}
            title={`${page.fileName}${page.illegibleCount > 0 ? ` · ${page.illegibleCount} [ilegível]` : ""}`}
            onClick={() => onSelectPage(index)}
            className={[
              "thumb-tile group shrink-0 p-0.5 focus-visible:outline-offset-2",
              thumbDimensions,
              isSelected ? "opacity-100" : "opacity-80 hover:opacity-100",
            ].join(" ")}
          >
            {/* Inner clipped preview frame */}
            <span className="relative block h-full w-full overflow-hidden rounded-[7px] bg-white">
              {page.previewUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={page.previewUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={[
                    "h-full w-full object-cover transition-opacity duration-150",
                    isRefining ? "opacity-65" : "",
                  ].join(" ")}
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center bg-[var(--bg-inset)] text-[var(--fg-muted)]">
                  <FileImage className="h-4 w-4" aria-hidden="true" />
                </span>
              )}

              {/* Shimmer sweep while AI is refining this page */}
              {isRefining ? (
                <span
                  aria-hidden="true"
                  className="skeleton-shimmer pointer-events-none absolute inset-0 opacity-45"
                />
              ) : null}

              {/* Crisp dark page number chip (bottom-left) */}
              <span
                aria-hidden="true"
                className="absolute bottom-0.5 left-0.5 rounded bg-slate-950/80 px-1 py-[1px] font-mono text-[9px] font-semibold leading-none text-white tabular-nums"
              >
                {numLabel}
              </span>

              {/* Subtle AI / status indicator (bottom-right) */}
              {isRefining ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 right-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-white"
                >
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                </span>
              ) : isError ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 right-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--danger-soft)] text-[var(--danger)] ring-1 ring-[var(--danger-border)]"
                >
                  <AlertCircle className="h-2.5 w-2.5" />
                </span>
              ) : isRefinedActive ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 right-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--btn-primary-bg)]/90 text-white"
                >
                  <Sparkles className="h-2 w-2" />
                </span>
              ) : null}
            </span>

            {/* Active page cobalt circular check badge (top-right, unclipped) */}
            {isSelected ? (
              <span
                aria-hidden="true"
                className="animate-badge-pop pointer-events-none absolute -right-1.5 -top-1.5 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-white shadow-sm ring-2 ring-[var(--bg-surface)]"
              >
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
            ) : null}

            {/* Discreet violet [ilegível] indicator (top-left, unclipped) */}
            {page.illegibleCount > 0 ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-[var(--warning-dot)] ring-2 ring-[var(--bg-surface)]"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  if (variant === "mobile") {
    return (
      <div className="mt-2 flex items-center gap-1.5">
        <button
          type="button"
          disabled={safeIndex === 0}
          onClick={() => onSelectPage(safeIndex - 1)}
          aria-label="Página anterior"
          className="btn-secondary h-11 w-10 shrink-0"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        {thumbnailList}

        <button
          type="button"
          disabled={safeIndex === pages.length - 1}
          onClick={() => onSelectPage(safeIndex + 1)}
          aria-label="Próxima página"
          className="btn-secondary h-11 w-10 shrink-0"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="glass-bar border-t border-[var(--glass-border)] px-3.5 py-2">
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 font-medium text-[var(--fg-primary)]">
            Seleção e Miniaturas
          </span>
          <span
            aria-hidden="true"
            className="h-3 w-px shrink-0 bg-[var(--border-strong)]"
          />
          <span
            className="min-w-0 truncate font-mono text-[var(--fg-secondary)] tabular-nums"
            title={currentPage.fileName}
          >
            {pageNumberLabel}/{totalPagesLabel} · {currentPage.fileName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-[var(--fg-muted)]">
          {modelUsed ? (
            <span className="hidden xl:inline">{modelUsed}</span>
          ) : null}
          {modelUsed ? (
            <span aria-hidden="true" className="hidden xl:inline">
              ·
            </span>
          ) : null}
          <span>Alt + ← / →</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safeIndex === 0}
          onClick={() => onSelectPage(safeIndex - 1)}
          aria-label="Página anterior"
          className="btn-secondary h-8 w-8 shrink-0"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        {thumbnailList}

        <button
          type="button"
          disabled={safeIndex === pages.length - 1}
          onClick={() => onSelectPage(safeIndex + 1)}
          aria-label="Próxima página"
          className="btn-secondary h-8 w-8 shrink-0"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
