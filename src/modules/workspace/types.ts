import type { RefinementInference } from "@/modules/transcription/types";

export type WorkspaceStage = "upload" | "transcribing" | "review";
export type PageVersionKey = "original" | "refined";
export type PageRefinementStatus = "idle" | "refining" | "ready" | "error";

export interface PageRefinementData {
  markdown: string;
  aiSnapshotMarkdown: string;
  inferences: RefinementInference[];
  structureChanges: string[];
  summary: string;
  model: string;
  wasManuallyEdited: boolean;
  isOutdatedRelativeToOriginal: boolean;
}

export interface BatchRefinementProgress {
  completed: number;
  total: number;
  currentPageNumber: number;
}

export interface QueuedPageItem {
  id: string;
  file: File;
  originalName: string;
  originalSizeBytes: number;
  sizeBytes: number;
  width: number;
  height: number;
  wasCompressed: boolean;
  previewUrl: string;
}

export interface ReviewPageItem {
  id: string;
  pageNumber: number;
  fileName: string;
  previewUrl: string;
  sourceFile: File;
  originalMarkdown: string;
  refined: PageRefinementData | null;
  activeVersion: PageVersionKey;
  refinementStatus: PageRefinementStatus;
  refinementError: string | null;
  markdown: string;
  illegibleCount: number;
  isDemoSample?: boolean;
}

export interface ResizeImageResult {
  file: File;
  originalSizeBytes: number;
  sizeBytes: number;
  width: number;
  height: number;
  wasCompressed: boolean;
}
