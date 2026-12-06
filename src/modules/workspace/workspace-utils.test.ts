import { describe, expect, it } from "vitest";
import type { RefinePageResponse } from "@/modules/transcription/types";
import type { ReviewPageItem } from "./types";
import {
  applyPageRefinement,
  combineWorkspaceMarkdown,
  countActiveRefinedPages,
  countTotalIllegible,
  dismissPageRefinementError,
  findNextIllegiblePageIndex,
  formatBytes,
  getPendingRefinementPages,
  moveItem,
  restoreAiRefinementSnapshot,
  sanitizeExportFileName,
  setPageActiveVersion,
  setPageRefinementState,
  shouldWarnBeforeUnload,
  splitIllegibleSegments,
  updatePageMarkdown,
} from "./workspace-utils";

function makeSamplePage(
  overrides: Partial<ReviewPageItem> &
    Pick<ReviewPageItem, "id" | "pageNumber" | "fileName" | "markdown" | "illegibleCount">,
): ReviewPageItem {
  return {
    previewUrl: `blob:${overrides.id}`,
    sourceFile: new File(["img"], overrides.fileName, { type: "image/jpeg" }),
    originalMarkdown: overrides.markdown,
    refined: null,
    activeVersion: "original",
    refinementStatus: "idle",
    refinementError: null,
    ...overrides,
  };
}

const SAMPLE_PAGES: ReviewPageItem[] = [
  makeSamplePage({
    id: "p1",
    pageNumber: 1,
    fileName: "pag-1.jpg",
    markdown: "# Aula 1\n\nResumo limpo.",
    illegibleCount: 0,
  }),
  makeSamplePage({
    id: "p2",
    pageNumber: 2,
    fileName: "pag-2.jpg",
    markdown: "## Observações\n\nTrecho com [ilegível] e [illegible].",
    illegibleCount: 2,
  }),
  makeSamplePage({
    id: "p3",
    pageNumber: 3,
    fileName: "pag-3.jpg",
    markdown: "Conclusão [ilegível].",
    illegibleCount: 1,
  }),
];

const SAMPLE_REFINEMENT: RefinePageResponse = {
  model: "gemini-2.5-flash",
  markdown: "## Observações\n\n- Trecho com `git status` e `git diff`.",
  illegibleCount: 0,
  inferences: [
    {
      inferredText: "git status",
      context: "Trecho com git status",
      reason: "Traço compatível e contexto de Git",
      confidence: "high",
    },
  ],
  structureChanges: ["Organizou em lista com marcadores"],
  summary: "1 termo estimado e lista organizada.",
};

describe("workspace-utils", () => {
  it("reorders items immutably and handles out-of-bounds safely", () => {
    const input = ["A", "B", "C"];
    expect(moveItem(input, 0, 2)).toEqual(["B", "C", "A"]);
    expect(moveItem(input, 2, 0)).toEqual(["C", "A", "B"]);
    expect(moveItem(input, -1, 1)).toEqual(["A", "B", "C"]);
    expect(input).toEqual(["A", "B", "C"]);
  });

  it("updates a single page markdown and recalculates illegibleCount", () => {
    const updated = updatePageMarkdown(
      SAMPLE_PAGES,
      1,
      "## Observações\n\nTexto revisado sem pendências.",
    );

    expect(updated[1].illegibleCount).toBe(0);
    expect(updated[0]).toBe(SAMPLE_PAGES[0]);
    expect(countTotalIllegible(updated)).toBe(1);
  });

  it("combines non-empty pages in real time with horizontal rule separator", () => {
    expect(combineWorkspaceMarkdown(SAMPLE_PAGES)).toBe(
      "# Aula 1\n\nResumo limpo.\n\n---\n\n## Observações\n\nTrecho com [ilegível] e [illegible].\n\n---\n\nConclusão [ilegível].",
    );
  });

  it("cycles through pages containing illegible markers", () => {
    expect(findNextIllegiblePageIndex(SAMPLE_PAGES, 0)).toBe(1);
    expect(findNextIllegiblePageIndex(SAMPLE_PAGES, 1)).toBe(2);
    expect(findNextIllegiblePageIndex(SAMPLE_PAGES, 2)).toBe(1);
    expect(
      findNextIllegiblePageIndex(
        SAMPLE_PAGES.map((p) => ({ ...p, illegibleCount: 0 })),
        0,
      ),
    ).toBe(-1);
  });

  it("sanitizes document titles into safe .md filenames with date fallback", () => {
    const date = new Date(2026, 11, 5);
    expect(sanitizeExportFileName("História do Brasil — Aula 04!", date)).toBe(
      "historia-do-brasil-aula-04.md",
    );
    expect(sanitizeExportFileName("   ", date)).toBe("anotacoes-2026-12-05.md");
    expect(sanitizeExportFileName("resumo.md", date)).toBe("resumo.md");
  });

  it("formats byte sizes readably", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(348 * 1024)).toBe("348 KB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1,5 MB");
  });

  it("splits text into normal and illegible highlight segments", () => {
    expect(splitIllegibleSegments("Palavra [ilegível] e [illegible] fim")).toEqual([
      { text: "Palavra ", isIllegible: false },
      { text: "[ilegível]", isIllegible: true },
      { text: " e ", isIllegible: false },
      { text: "[illegible]", isIllegible: true },
      { text: " fim", isIllegible: false },
    ]);
  });

  it("applies AI refinement, activates refined version, and propagates to combined markdown and counters", () => {
    const refinedPages = applyPageRefinement(SAMPLE_PAGES, "p2", SAMPLE_REFINEMENT);

    expect(refinedPages[1].activeVersion).toBe("refined");
    expect(refinedPages[1].refinementStatus).toBe("ready");
    expect(refinedPages[1].markdown).toBe(SAMPLE_REFINEMENT.markdown);
    expect(refinedPages[1].originalMarkdown).toBe(SAMPLE_PAGES[1].originalMarkdown);
    expect(refinedPages[1].illegibleCount).toBe(0);
    expect(countActiveRefinedPages(refinedPages)).toBe(1);
    expect(countTotalIllegible(refinedPages)).toBe(1);
    expect(combineWorkspaceMarkdown(refinedPages)).toContain("`git status`");

    // Switching back to original restores original markdown and illegible count non-destructively
    const backToOriginal = setPageActiveVersion(refinedPages, 1, "original");
    expect(backToOriginal[1].activeVersion).toBe("original");
    expect(backToOriginal[1].markdown).toBe(SAMPLE_PAGES[1].originalMarkdown);
    expect(backToOriginal[1].illegibleCount).toBe(2);
    expect(backToOriginal[1].refined?.markdown).toBe(SAMPLE_REFINEMENT.markdown);
    expect(countActiveRefinedPages(backToOriginal)).toBe(0);
    expect(countTotalIllegible(backToOriginal)).toBe(3);

    // Switching to refined on an unrefined page is a safe no-op
    const ignored = setPageActiveVersion(SAMPLE_PAGES, 0, "refined");
    expect(ignored[0].activeVersion).toBe("original");
  });

  it("tracks manual edits on refined version without mutating original and supports snapshot restore", () => {
    const refinedPages = applyPageRefinement(SAMPLE_PAGES, "p2", SAMPLE_REFINEMENT);
    const manuallyEdited = updatePageMarkdown(
      refinedPages,
      1,
      "## Observações\n\n- Trecho ajustado pelo usuário [ilegível].",
    );

    expect(manuallyEdited[1].originalMarkdown).toBe(SAMPLE_PAGES[1].originalMarkdown);
    expect(manuallyEdited[1].refined?.wasManuallyEdited).toBe(true);
    expect(manuallyEdited[1].refined?.aiSnapshotMarkdown).toBe(
      SAMPLE_REFINEMENT.markdown,
    );
    expect(manuallyEdited[1].illegibleCount).toBe(1);

    const restored = restoreAiRefinementSnapshot(manuallyEdited, 1);
    expect(restored[1].refined?.wasManuallyEdited).toBe(false);
    expect(restored[1].markdown).toBe(SAMPLE_REFINEMENT.markdown);
    expect(restored[1].illegibleCount).toBe(0);
  });

  it("marks refined version outdated when original is edited after refinement", () => {
    const refinedPages = applyPageRefinement(SAMPLE_PAGES, "p2", SAMPLE_REFINEMENT);
    const viewingOriginal = setPageActiveVersion(refinedPages, 1, "original");
    const editedOriginal = updatePageMarkdown(
      viewingOriginal,
      1,
      "## Observações\n\nOriginal corrigida manualmente.",
    );

    expect(editedOriginal[1].originalMarkdown).toBe(
      "## Observações\n\nOriginal corrigida manualmente.",
    );
    expect(editedOriginal[1].refined?.markdown).toBe(SAMPLE_REFINEMENT.markdown);
    expect(editedOriginal[1].refined?.isOutdatedRelativeToOriginal).toBe(true);
  });

  it("includes unrefined and errored pages in pending batch list and excludes empty pages", () => {
    const refinedOne = applyPageRefinement(SAMPLE_PAGES, "p1", SAMPLE_REFINEMENT);
    const withError = setPageRefinementState(
      refinedOne,
      "p1",
      "error",
      "Timeout temporário",
    );
    const withEmpty = [
      ...withError,
      makeSamplePage({
        id: "p4",
        pageNumber: 4,
        fileName: "pag-4.jpg",
        markdown: "   ",
        illegibleCount: 0,
      }),
    ];

    const pendingIds = getPendingRefinementPages(withEmpty).map((p) => p.id);
    expect(pendingIds).toEqual(["p1", "p2", "p3"]);

    const dismissed = dismissPageRefinementError(withError, "p1");
    expect(dismissed[0].refinementError).toBeNull();
    expect(dismissed[0].refinementStatus).toBe("ready");
  });

  it("enables beforeunload protection only when queue, review pages, or transcription are active", () => {
    expect(
      shouldWarnBeforeUnload({ queuedCount: 0, reviewCount: 0, stage: "upload" }),
    ).toBe(false);
    expect(
      shouldWarnBeforeUnload({ queuedCount: 1, reviewCount: 0, stage: "upload" }),
    ).toBe(true);
    expect(
      shouldWarnBeforeUnload({ queuedCount: 0, reviewCount: 2, stage: "review" }),
    ).toBe(true);
    expect(
      shouldWarnBeforeUnload({
        queuedCount: 0,
        reviewCount: 0,
        stage: "transcribing",
      }),
    ).toBe(true);
  });
});
