import { countIllegibleMarkers } from "@/modules/transcription/prompt";
import type { RefinePageResponse } from "@/modules/transcription/types";
import type {
  PageRefinementStatus,
  PageVersionKey,
  ReviewPageItem,
  WorkspaceStage,
} from "./types";

const ILLEGIBLE_SPLIT_REGEX = /(\[(?:ileg[ií]vel|illegible)\])/gi;
const ILLEGIBLE_EXACT_REGEX = /^\[(?:ileg[ií]vel|illegible)\]$/i;

export function moveItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function combineWorkspaceMarkdown(
  pages: readonly Pick<ReviewPageItem, "markdown">[],
): string {
  return pages
    .map((page) => page.markdown.trim())
    .filter((content) => content.length > 0)
    .join("\n\n---\n\n");
}

export function updatePageMarkdown(
  pages: readonly ReviewPageItem[],
  pageIndex: number,
  nextMarkdown: string,
): ReviewPageItem[] {
  if (pageIndex < 0 || pageIndex >= pages.length) {
    return [...pages];
  }

  return pages.map((page, index) => {
    if (index !== pageIndex) {
      return page;
    }

    const illegibleCount = countIllegibleMarkers(nextMarkdown);

    if (page.activeVersion === "refined" && page.refined !== null) {
      return {
        ...page,
        refined: {
          ...page.refined,
          markdown: nextMarkdown,
          wasManuallyEdited: nextMarkdown !== page.refined.aiSnapshotMarkdown,
        },
        markdown: nextMarkdown,
        illegibleCount,
      };
    }

    return {
      ...page,
      originalMarkdown: nextMarkdown,
      refined:
        page.refined !== null && nextMarkdown !== page.originalMarkdown
          ? {
              ...page.refined,
              isOutdatedRelativeToOriginal: true,
            }
          : page.refined,
      markdown: nextMarkdown,
      illegibleCount,
    };
  });
}

export function setPageActiveVersion(
  pages: readonly ReviewPageItem[],
  pageIndex: number,
  version: PageVersionKey,
): ReviewPageItem[] {
  if (pageIndex < 0 || pageIndex >= pages.length) {
    return [...pages];
  }

  return pages.map((page, index) => {
    if (index !== pageIndex) {
      return page;
    }

    if (version === "refined" && page.refined === null) {
      return page;
    }

    if (page.activeVersion === version) {
      return page;
    }

    const activeMarkdown =
      version === "refined" && page.refined !== null
        ? page.refined.markdown
        : page.originalMarkdown;

    return {
      ...page,
      activeVersion: version,
      markdown: activeMarkdown,
      illegibleCount: countIllegibleMarkers(activeMarkdown),
    };
  });
}

export function setPageRefinementState(
  pages: readonly ReviewPageItem[],
  pageId: string,
  status: PageRefinementStatus,
  errorMessage: string | null = null,
): ReviewPageItem[] {
  return pages.map((page) => {
    if (page.id !== pageId) {
      return page;
    }

    return {
      ...page,
      refinementStatus: status,
      refinementError: errorMessage,
    };
  });
}

export function applyPageRefinement(
  pages: readonly ReviewPageItem[],
  pageId: string,
  response: RefinePageResponse,
): ReviewPageItem[] {
  return pages.map((page) => {
    if (page.id !== pageId) {
      return page;
    }

    return {
      ...page,
      refined: {
        markdown: response.markdown,
        aiSnapshotMarkdown: response.markdown,
        inferences: response.inferences,
        structureChanges: response.structureChanges,
        summary: response.summary,
        model: response.model,
        wasManuallyEdited: false,
        isOutdatedRelativeToOriginal: false,
      },
      activeVersion: "refined",
      refinementStatus: "ready",
      refinementError: null,
      markdown: response.markdown,
      illegibleCount: countIllegibleMarkers(response.markdown),
    };
  });
}

export function restoreAiRefinementSnapshot(
  pages: readonly ReviewPageItem[],
  pageIndex: number,
): ReviewPageItem[] {
  if (pageIndex < 0 || pageIndex >= pages.length) {
    return [...pages];
  }

  return pages.map((page, index) => {
    if (index !== pageIndex || page.refined === null) {
      return page;
    }

    const restoredMarkdown = page.refined.aiSnapshotMarkdown;
    const isRefinedActive = page.activeVersion === "refined";

    return {
      ...page,
      refined: {
        ...page.refined,
        markdown: restoredMarkdown,
        wasManuallyEdited: false,
      },
      markdown: isRefinedActive ? restoredMarkdown : page.markdown,
      illegibleCount: isRefinedActive
        ? countIllegibleMarkers(restoredMarkdown)
        : page.illegibleCount,
    };
  });
}

export function dismissPageRefinementError(
  pages: readonly ReviewPageItem[],
  pageId: string,
): ReviewPageItem[] {
  return pages.map((page) => {
    if (page.id !== pageId) {
      return page;
    }

    return {
      ...page,
      refinementStatus: page.refined !== null ? "ready" : "idle",
      refinementError: null,
    };
  });
}

export function countActiveRefinedPages(
  pages: readonly Pick<ReviewPageItem, "activeVersion" | "refined">[],
): number {
  return pages.filter(
    (page) => page.activeVersion === "refined" && page.refined !== null,
  ).length;
}

export function getPendingRefinementPages<
  T extends Pick<
    ReviewPageItem,
    "refined" | "refinementStatus" | "originalMarkdown"
  >,
>(pages: readonly T[]): T[] {
  return pages.filter(
    (page) =>
      page.originalMarkdown.trim().length > 0 &&
      (page.refined === null || page.refinementStatus === "error"),
  );
}

export function getRefinablePages<
  T extends Pick<ReviewPageItem, "originalMarkdown">,
>(pages: readonly T[]): T[] {
  return pages.filter((page) => page.originalMarkdown.trim().length > 0);
}

export function countTotalIllegible(
  pages: readonly Pick<ReviewPageItem, "illegibleCount">[],
): number {
  return pages.reduce((sum, page) => sum + page.illegibleCount, 0);
}

export function findNextIllegiblePageIndex(
  pages: readonly Pick<ReviewPageItem, "illegibleCount">[],
  currentIndex: number,
): number {
  if (pages.length === 0) {
    return -1;
  }

  for (let offset = 1; offset <= pages.length; offset += 1) {
    const candidateIndex = (currentIndex + offset) % pages.length;
    if (pages[candidateIndex].illegibleCount > 0) {
      return candidateIndex;
    }
  }

  return -1;
}

export function formatIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function sanitizeExportFileName(
  title: string,
  fallbackDate: Date = new Date(),
): string {
  const normalized = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\.md$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  if (!normalized) {
    return `anotacoes-${formatIsoDate(fallbackDate)}.md`;
  }

  return `${normalized}.md`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function splitIllegibleSegments(
  text: string,
): Array<{ text: string; isIllegible: boolean }> {
  if (!text) {
    return [];
  }

  return text
    .split(ILLEGIBLE_SPLIT_REGEX)
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      isIllegible: ILLEGIBLE_EXACT_REGEX.test(part),
    }));
}

export function shouldWarnBeforeUnload(params: {
  queuedCount: number;
  reviewCount: number;
  stage: WorkspaceStage;
}): boolean {
  return (
    params.queuedCount > 0 ||
    params.reviewCount > 0 ||
    params.stage === "transcribing"
  );
}

export function downloadMarkdownFile(
  markdown: string,
  documentTitle: string,
): string {
  const fileName = sanitizeExportFileName(documentTitle);
  const content = markdown.endsWith("\n") ? markdown : `${markdown}\n`;
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1_000);

  return fileName;
}
