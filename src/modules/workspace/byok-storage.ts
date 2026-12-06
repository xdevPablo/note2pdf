export const BYOK_SESSION_STORAGE_KEY = "note2pdf-byok-gemini-key";

const MIN_KEY_LENGTH = 10;
const MAX_KEY_LENGTH = 256;
const VALID_KEY_CHARS_REGEX = /^[\x21-\x7e]+$/;

export type SessionStorageLike = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

let inMemoryFallbackKey: string | null = null;
const byokListeners = new Set<() => void>();

function notifyByokListeners(): void {
  for (const listener of byokListeners) {
    listener();
  }
}

export function subscribeByokApiKey(listener: () => void): () => void {
  byokListeners.add(listener);
  return () => {
    byokListeners.delete(listener);
  };
}

export function getByokServerSnapshot(): string | null {
  return null;
}

function resolveStorage(
  storage?: SessionStorageLike | null,
): SessionStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function validateByokInputKey(
  raw: string,
): { ok: true; key: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      message: "Cole uma chave da API Gemini para usar nesta sessão.",
    };
  }

  if (
    trimmed.length < MIN_KEY_LENGTH ||
    trimmed.length > MAX_KEY_LENGTH ||
    !VALID_KEY_CHARS_REGEX.test(trimmed)
  ) {
    return {
      ok: false,
      message:
        "Formato de chave inválido. Cole a chave sem espaços extras (obtida no Google AI Studio).",
    };
  }

  return { ok: true, key: trimmed };
}

export function readByokApiKey(
  storage?: SessionStorageLike | null,
): string | null {
  const resolved = resolveStorage(storage);
  if (resolved) {
    try {
      const stored = resolved.getItem(BYOK_SESSION_STORAGE_KEY)?.trim();
      if (stored) {
        inMemoryFallbackKey = stored;
        return stored;
      }
    } catch {
      // Fallback para memória se sessionStorage estiver bloqueado
    }
  }

  return inMemoryFallbackKey;
}

export function saveByokApiKey(
  key: string,
  storage?: SessionStorageLike | null,
): void {
  const trimmed = key.trim();
  inMemoryFallbackKey = trimmed || null;

  const resolved = resolveStorage(storage);
  if (resolved) {
    try {
      if (trimmed) {
        resolved.setItem(BYOK_SESSION_STORAGE_KEY, trimmed);
      } else {
        resolved.removeItem(BYOK_SESSION_STORAGE_KEY);
      }
    } catch {
      // Mantém apenas em memória caso sessionStorage lance SecurityError/QuotaExceededError
    }
  }

  notifyByokListeners();
}

export function clearByokApiKey(storage?: SessionStorageLike | null): void {
  inMemoryFallbackKey = null;
  const resolved = resolveStorage(storage);
  if (resolved) {
    try {
      resolved.removeItem(BYOK_SESSION_STORAGE_KEY);
    } catch {
      // Ignora erro de storage bloqueado
    }
  }

  notifyByokListeners();
}
