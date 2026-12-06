"use client";

import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { validateByokInputKey } from "./byok-storage";

export interface QuotaFallbackReason {
  code: "DAILY_LIMIT_EXCEEDED" | "RATE_LIMITED" | "INVALID_API_KEY";
  message: string;
  keySource?: "shared" | "byok";
  action: "transcribe" | "refine";
}

interface QuotaFallbackModalProps {
  open: boolean;
  reason: QuotaFallbackReason | null;
  githubRepoUrl: string | null;
  hasActiveByokKey: boolean;
  onClose: () => void;
  onTryDemoSample: () => void;
  onSaveByokKey: (key: string) => void;
  onClearByokKey: () => void;
}

export function QuotaFallbackModal({
  open,
  reason,
  githubRepoUrl,
  hasActiveByokKey,
  onClose,
  onTryDemoSample,
  onSaveByokKey,
  onClearByokKey,
}: QuotaFallbackModalProps) {
  const titleId = useId();
  const inputId = useId();
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, open]);

  if (!open || !reason) {
    return null;
  }

  const isInvalidByok = reason.code === "INVALID_API_KEY";
  const isByokRateLimited =
    reason.code === "RATE_LIMITED" && reason.keySource === "byok";

  const heading = isInvalidByok
    ? "Chave própria da API Gemini recusada"
    : isByokRateLimited
      ? "Limite atingido na sua chave da API Gemini"
      : "Limite da demo gratuita atingido";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateByokInputKey(apiKeyInput);
    if (!checked.ok) {
      setValidationError(checked.message);
      return;
    }

    setValidationError(null);
    setApiKeyInput("");
    setShowKey(false);
    onSaveByokKey(checked.key);
  }

  function handleCloseModal() {
    setValidationError(null);
    setApiKeyInput("");
    setShowKey(false);
    onClose();
  }

  function handleClear() {
    setValidationError(null);
    setApiKeyInput("");
    setShowKey(false);
    onClearByokKey();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      onClick={handleCloseModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className="animate-banner-enter max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-fg)]">
              <AlertCircle className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-serif text-lg font-semibold leading-snug text-[var(--fg-primary)]"
              >
                {heading}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--fg-secondary)]">
                {reason.message}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Fechar opções de continuidade"
            className="btn-secondary h-9 w-9 shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          {/* Saída 1: Exemplo pronto (zero cota) */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg-primary)]">
                  <BookOpen
                    className="h-4 w-4 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  Explorar o exemplo pronto
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-secondary)]">
                  Teste zoom, miniaturas, Original | Revisada, editor, .md e PDF
                  A4 sem gastar cota.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleCloseModal();
                  onTryDemoSample();
                }}
                className="btn-secondary min-h-10 shrink-0 px-3.5 py-2 text-xs font-semibold sm:min-h-9"
              >
                Abrir exemplo
              </button>
            </div>
          </div>

          {/* Saída 2: Rodar localmente (oculto se NEXT_PUBLIC_GITHUB_REPO_URL não preenchida) */}
          {githubRepoUrl ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg-primary)]">
                    <Laptop
                      className="h-4 w-4 shrink-0 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    Usar no próprio computador sem limites
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-secondary)]">
                    Rode localmente com até 10 páginas por lote, 15 MB e sem
                    limite diário compartilhado.
                  </p>
                </div>
                <a
                  href={githubRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary min-h-10 shrink-0 px-3.5 py-2 text-xs font-semibold sm:min-h-9"
                >
                  Ver no GitHub
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : null}

          {/* Saída 3: BYOK opcional apenas para esta sessão */}
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg-primary)]">
                <KeyRound
                  className="h-4 w-4 shrink-0 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Usar chave própria do Google AI Studio (opcional)
              </p>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Obter chave
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>

            <p className="mt-1 text-xs leading-relaxed text-[var(--fg-secondary)]">
              Fica apenas na memória/sessionStorage desta aba, é enviada via{" "}
              <code className="rounded bg-[var(--bg-inset)] px-1 py-0.5 font-mono text-[11px] text-[var(--fg-primary)]">
                x-gemini-api-key
              </code>
              , nunca é gravada em logs e pula o limite da cota compartilhada.
            </p>

            <div className="mt-3 flex items-stretch gap-2">
              <div className="relative flex-1">
                <label htmlFor={inputId} className="sr-only">
                  Chave da API Gemini do Google AI Studio
                </label>
                <input
                  id={inputId}
                  type={showKey ? "text" : "password"}
                  value={apiKeyInput}
                  onChange={(event) => {
                    setApiKeyInput(event.target.value);
                    if (validationError) {
                      setValidationError(null);
                    }
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Cole sua chave AIza..."
                  className="min-h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-3 pr-10 font-mono text-xs text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? "Ocultar chave" : "Mostrar chave"}
                  className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--fg-muted)] transition-colors hover:text-[var(--fg-primary)]"
                >
                  {showKey ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <button
                type="submit"
                className="btn-primary min-h-10 shrink-0 px-3.5 py-2 text-xs"
              >
                Usar na sessão
              </button>
            </div>

            {validationError ? (
              <p
                role="alert"
                className="mt-2 text-xs font-medium text-[var(--danger)]"
              >
                {validationError}
              </p>
            ) : null}

            {hasActiveByokKey ? (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                <span className="text-[var(--fg-secondary)]">
                  Há uma chave pessoal ativa nesta aba.
                </span>
                <button
                  type="button"
                  onClick={handleClear}
                  className="btn-ghost-danger px-2.5 py-1 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remover chave
                </button>
              </div>
            ) : null}
          </form>
        </div>
      </div>
    </div>
  );
}
