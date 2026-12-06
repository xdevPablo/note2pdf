import { AppError } from "@/shared/errors";
import type { TranscribedPage, TranscriptionLocale } from "./types";

const ILLEGIBLE_MARKER_REGEX = /\[(?:ileg[ií]vel|illegible)\]/gi;

export function buildTranscriptionPrompt(params: {
  pageCount: number;
  locale: TranscriptionLocale;
}): string {
  const { pageCount, locale } = params;

  if (locale === "en") {
    return [
      `You are a precise handwriting-to-Markdown transcriber.`,
      `You will receive ${pageCount} handwritten notebook page image(s) in order (page 1 to page ${pageCount}).`,
      `Rules:`,
      `- Transcribe each page faithfully into clean GitHub-Flavored Markdown (# headings, ## subheadings, bullet/numbered lists, checklists, bold/italic emphasis, blockquotes, and simple tables when clearly drawn).`,
      `- Do not summarize, omit, or invent text. Only rejoin words split across lines with a hyphen.`,
      `- Whenever a word or phrase cannot be read reliably, write [illegible] instead of guessing.`,
      `- Return ONLY a valid JSON object matching this exact schema (no markdown code fences, no extra prose):`,
      `{"pages":[{"pageNumber":1,"markdown":"..."}]}`,
      `- The "pages" array MUST contain exactly ${pageCount} item(s), ordered from pageNumber 1 to ${pageCount}.`,
    ].join("\n");
  }

  return [
    `Você é um transcritor preciso de anotações manuscritas para Markdown.`,
    `Você receberá ${pageCount} foto(s) de páginas de caderno em ordem (página 1 até página ${pageCount}).`,
    `Regras:`,
    `- Transcreva cada página com fidelidade em GitHub-Flavored Markdown limpo (títulos #, subtítulos ##, listas com marcadores ou numeradas, checklists, negrito/itálico, citações e tabelas simples quando desenhadas).`,
    `- Não resuma, não omita e não invente conteúdo. Una apenas palavras quebradas por hifenização no fim da linha.`,
    `- Sempre que uma palavra ou trecho não puder ser lido com segurança, escreva [ilegível] sem adivinhar.`,
    `- Retorne SOMENTE um JSON válido neste formato exato (sem blocos \`\`\`json e sem texto extra):`,
    `{"pages":[{"pageNumber":1,"markdown":"..."}]}`,
    `- O array "pages" DEVE conter exatamente ${pageCount} item(ns), ordenados de pageNumber 1 até ${pageCount}.`,
  ].join("\n");
}

export function countIllegibleMarkers(markdown: string): number {
  const matches = markdown.match(ILLEGIBLE_MARKER_REGEX);
  return matches ? matches.length : 0;
}

export function stripMarkdownCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

interface RawPageCandidate {
  pageNumber?: unknown;
  markdown?: unknown;
}

export function parseTranscriptionOutput(
  rawText: string,
  fileNames: readonly string[],
): TranscribedPage[] {
  const cleaned = stripMarkdownCodeFence(rawText);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (error) {
    throw new AppError(
      "UPSTREAM_ERROR",
      502,
      "A resposta da IA não pôde ser interpretada. Tente novamente.",
      { cause: error },
    );
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("pages" in parsed) ||
    !Array.isArray((parsed as { pages: unknown }).pages)
  ) {
    throw new AppError(
      "UPSTREAM_ERROR",
      502,
      "A resposta da IA veio em formato inesperado. Tente novamente.",
    );
  }

  const rawPages = (parsed as { pages: RawPageCandidate[] }).pages;
  if (rawPages.length !== fileNames.length) {
    throw new AppError(
      "UPSTREAM_ERROR",
      502,
      "A IA não retornou todas as páginas enviadas. Tente novamente.",
    );
  }

  const normalized = rawPages.map((item, index) => {
    if (
      typeof item !== "object" ||
      item === null ||
      typeof item.markdown !== "string"
    ) {
      throw new AppError(
        "UPSTREAM_ERROR",
        502,
        "A resposta da IA contém páginas inválidas. Tente novamente.",
      );
    }

    const pageNumber =
      typeof item.pageNumber === "number" &&
      Number.isInteger(item.pageNumber) &&
      item.pageNumber >= 1 &&
      item.pageNumber <= fileNames.length
        ? item.pageNumber
        : index + 1;

    return {
      pageNumber,
      markdown: item.markdown.trim(),
    };
  });

  const uniquePageNumbers = new Set(normalized.map((item) => item.pageNumber));
  const ordered =
    uniquePageNumbers.size === fileNames.length
      ? [...normalized].sort((a, b) => a.pageNumber - b.pageNumber)
      : normalized.map((item, index) => ({
          ...item,
          pageNumber: index + 1,
        }));

  return ordered.map((item, index) => ({
    pageNumber: index + 1,
    fileName: fileNames[index],
    markdown: item.markdown,
    illegibleCount: countIllegibleMarkers(item.markdown),
  }));
}

export function combinePageMarkdowns(pages: readonly TranscribedPage[]): string {
  return pages
    .map((page) => page.markdown.trim())
    .filter((content) => content.length > 0)
    .join("\n\n---\n\n");
}
