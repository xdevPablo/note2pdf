import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/refine/route";
import { mapGeminiError } from "@/infra/gemini-client";
import { refinePage } from "@/modules/transcription/refine-page";
import {
  buildRefinementPrompt,
  parseRefinementOutput,
} from "@/modules/transcription/refine-prompt";
import {
  MAX_FILE_SIZE_BYTES,
  MAX_REFINE_MARKDOWN_CHARS,
  type RefinementProvider,
} from "@/modules/transcription/types";
import {
  extractRefineInputFromFormData,
  normalizePageNumber,
  validateRefineInput,
} from "@/modules/transcription/validation";

function createJpegBytes(totalLength = 16): Uint8Array {
  const bytes = new Uint8Array(totalLength);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function createFile(bytes: Uint8Array, name: string, type: string): File {
  return new File([toArrayBuffer(bytes)], name, { type });
}

describe("refine validation and formData helpers", () => {
  it("normalizes pageNumber with safe integer fallback", () => {
    expect(normalizePageNumber("3")).toBe(3);
    expect(normalizePageNumber(2)).toBe(2);
    expect(normalizePageNumber("0")).toBe(1);
    expect(normalizePageNumber("-5")).toBe(1);
    expect(normalizePageNumber("abc")).toBe(1);
    expect(normalizePageNumber(null)).toBe(1);
  });

  it("extracts valid refine payload from FormData", () => {
    const file = createFile(createJpegBytes(), "pag-2.jpg", "image/jpeg");
    const formData = new FormData();
    formData.append("image", file);
    formData.append("markdown", "## Notas\n\n- Comando [ilegível]");
    formData.append("locale", "en");
    formData.append("pageNumber", "2");

    const extracted = extractRefineInputFromFormData(formData);
    expect(extracted.file.name).toBe("pag-2.jpg");
    expect(extracted.markdown).toBe("## Notas\n\n- Comando [ilegível]");
    expect(extracted.locale).toBe("en");
    expect(extracted.pageNumber).toBe(2);
  });

  it("rejects missing image, non-File image, and missing markdown", () => {
    const missingImage = new FormData();
    missingImage.append("markdown", "Texto");
    expect(() => extractRefineInputFromFormData(missingImage)).toThrow(
      expect.objectContaining({ code: "MISSING_FILES", status: 400 }),
    );

    const invalidImage = new FormData();
    invalidImage.append("image", "not-a-file");
    invalidImage.append("markdown", "Texto");
    expect(() => extractRefineInputFromFormData(invalidImage)).toThrow(
      expect.objectContaining({ code: "INVALID_FILE_TYPE", status: 400 }),
    );

    const missingMarkdown = new FormData();
    missingMarkdown.append(
      "image",
      createFile(createJpegBytes(), "p1.jpg", "image/jpeg"),
    );
    expect(() => extractRefineInputFromFormData(missingMarkdown)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT", status: 400 }),
    );
  });

  it("rejects empty markdown, oversized markdown, spoofed image, and >4 MB image", async () => {
    const validFile = createFile(createJpegBytes(), "p1.jpg", "image/jpeg");

    await expect(
      validateRefineInput({ file: validFile, markdown: "   \n  " }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT", status: 400 });

    await expect(
      validateRefineInput({
        file: validFile,
        markdown: "a".repeat(MAX_REFINE_MARKDOWN_CHARS + 1),
      }),
    ).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE", status: 413 });

    const spoofedFile = createFile(
      new TextEncoder().encode("not-an-image"),
      "fake.jpg",
      "image/jpeg",
    );
    await expect(
      validateRefineInput({ file: spoofedFile, markdown: "# Título" }),
    ).rejects.toMatchObject({ code: "INVALID_FILE_TYPE", status: 400 });

    const oversizedFile = createFile(
      createJpegBytes(MAX_FILE_SIZE_BYTES + 1),
      "big.jpg",
      "image/jpeg",
    );
    await expect(
      validateRefineInput({ file: oversizedFile, markdown: "# Título" }),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE", status: 413 });
  });
});

describe("refine prompt and parser", () => {
  it("builds delimited locale-aware prompts", () => {
    const ptPrompt = buildRefinementPrompt({
      markdown: "## Aula\n\n> seta errada",
      locale: "pt-BR",
      pageNumber: 3,
    });
    expect(ptPrompt).toContain("página 3");
    expect(ptPrompt).toContain("<markdown_atual>");
    expect(ptPrompt).toContain("</markdown_atual>");

    const enPrompt = buildRefinementPrompt({
      markdown: "## Class\n\n- [illegible]",
      locale: "en",
      pageNumber: 2,
    });
    expect(enPrompt).toContain("page 2");
    expect(enPrompt).toContain("<current_markdown>");
  });

  it("parses fenced JSON, sanitizes inferences, recalculates illegibleCount, and provides fallback summary", () => {
    const raw = [
      "```json",
      JSON.stringify({
        markdown: "## Git\n\n- Executar `git commit` e [ilegível]",
        inferences: [
          {
            inferredText: "git commit",
            context: "Executar git commit",
            reason: "Traço 'git c...' e contexto de versionamento",
            confidence: "HIGH",
          },
          {
            inferredText: "   ",
            context: "ignorar",
            reason: "vazio",
            confidence: "low",
          },
          {
            inferredText: "branch",
            context: "nova branch",
            reason: "contexto",
            confidence: "unknown-level",
          },
        ],
        structureChanges: [
          "Organizou subtítulo ## Git",
          "   ",
          "Formatou comando inline",
        ],
        summary: "   ",
      }),
      "```",
    ].join("\n");

    const parsed = parseRefinementOutput(raw, "pt-BR");
    expect(parsed).toEqual({
      markdown: "## Git\n\n- Executar `git commit` e [ilegível]",
      illegibleCount: 1,
      inferences: [
        {
          inferredText: "git commit",
          context: "Executar git commit",
          reason: "Traço 'git c...' e contexto de versionamento",
          confidence: "high",
        },
        {
          inferredText: "branch",
          context: "nova branch",
          reason: "contexto",
          confidence: "medium",
        },
      ],
      structureChanges: [
        "Organizou subtítulo ## Git",
        "Formatou comando inline",
      ],
      summary: "Revisão aplicada: 2 termos estimados e 2 ajustes de estrutura.",
    });
  });

  it("throws UPSTREAM_ERROR (502) for invalid JSON or empty markdown output", () => {
    expect(() => parseRefinementOutput("not-json")).toThrow(
      expect.objectContaining({ code: "UPSTREAM_ERROR", status: 502 }),
    );

    expect(() =>
      parseRefinementOutput(
        JSON.stringify({
          markdown: "   ",
          inferences: [],
          structureChanges: [],
          summary: "",
        }),
      ),
    ).toThrow(expect.objectContaining({ code: "UPSTREAM_ERROR", status: 502 }));
  });
});

describe("refinePage use case and refine error context", () => {
  it("orchestrates validation, provider invocation, and typed response", async () => {
    const provider: RefinementProvider = {
      refine: vi.fn().mockResolvedValue({
        model: "gemini-2.5-flash",
        rawText: JSON.stringify({
          markdown: "## Fluxo\n\n1. Abrir PR\n2. Rodar `npm test`",
          inferences: [
            {
              inferredText: "npm test",
              context: "Rodar npm test",
              reason: "Traço compatível com npm e contexto de validação",
              confidence: "high",
            },
          ],
          structureChanges: ["Converteu setas em lista numerada"],
          summary: "1 termo estimado e lista numerada organizada.",
        }),
      }),
    };

    const file = createFile(createJpegBytes(), "caderno-1.jpg", "image/jpeg");
    const response = await refinePage({
      file,
      markdown: "Fluxo\n> Abrir PR\n> Rodar [ilegível]",
      locale: "pt-BR",
      pageNumber: 1,
      provider,
    });

    expect(provider.refine).toHaveBeenCalledTimes(1);
    expect(response).toEqual({
      model: "gemini-2.5-flash",
      markdown: "## Fluxo\n\n1. Abrir PR\n2. Rodar `npm test`",
      illegibleCount: 0,
      inferences: [
        {
          inferredText: "npm test",
          context: "Rodar npm test",
          reason: "Traço compatível com npm e contexto de validação",
          confidence: "high",
        },
      ],
      structureChanges: ["Converteu setas em lista numerada"],
      summary: "1 termo estimado e lista numerada organizada.",
    });
  });

  it("maps timeout error with contextual refine message and distinguishes client abort", () => {
    const err = mapGeminiError(
      new DOMException("Timed out", "TimeoutError"),
      "refine",
      { timedOut: true },
    );
    expect(err.code).toBe("UPSTREAM_TIMEOUT");
    expect(err.status).toBe(504);
    expect(err.message).toContain("revisão contextual");

    const aborted = mapGeminiError(
      new DOMException("Aborted", "AbortError"),
      "refine",
      { clientAborted: true },
    );
    expect(aborted.code).toBe("REQUEST_ABORTED");
    expect(aborted.status).toBe(499);
  });
});

describe("POST /api/refine route edge cases", () => {
  it("returns 400 INVALID_FILE_TYPE for non-multipart requests", async () => {
    const request = new Request("http://localhost:3000/api/refine", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ markdown: "Oi" }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "INVALID_FILE_TYPE" },
    });
  });

  it("returns 400 MISSING_FILES when image is omitted", async () => {
    const formData = new FormData();
    formData.append("markdown", "## Teste");

    const request = new Request("http://localhost:3000/api/refine", {
      method: "POST",
      body: formData,
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "MISSING_FILES" },
    });
  });

  it("returns 400 INVALID_INPUT when markdown is empty", async () => {
    const formData = new FormData();
    formData.append(
      "image",
      createFile(createJpegBytes(), "pag-1.jpg", "image/jpeg"),
    );
    formData.append("markdown", "   ");

    const request = new Request("http://localhost:3000/api/refine", {
      method: "POST",
      body: formData,
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "INVALID_INPUT" },
    });
  });

  it("returns 499 REQUEST_ABORTED when request signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const request = new Request("http://localhost:3000/api/refine", {
      method: "POST",
      body: new FormData(),
      signal: controller.signal,
    });

    const response = await POST(request);
    expect(response.status).toBe(499);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "REQUEST_ABORTED" },
    });
  });
});
