export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "note2pdf-theme";

export function parseStoredTheme(
  value: string | null | undefined,
): ThemeMode | null {
  if (value === "light" || value === "dark") {
    return value;
  }
  return null;
}

export function resolveTheme(
  storedValue: string | null | undefined,
  prefersDark: boolean,
): ThemeMode {
  const parsed = parseStoredTheme(storedValue);
  if (parsed !== null) {
    return parsed;
  }
  return prefersDark ? "dark" : "light";
}

export function getThemeInitScript(): string {
  const keyLiteral = JSON.stringify(THEME_STORAGE_KEY);
  return `(function(){try{var k=${keyLiteral};var s=localStorage.getItem(k);var t=s==="dark"||s==="light"?s:(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");var r=document.documentElement;r.setAttribute("data-theme",t);r.style.colorScheme=t;}catch(e){}})();`;
}

type ThemeListener = () => void;

const themeListeners = new Set<ThemeListener>();

function emitThemeChange(): void {
  for (const listener of themeListeners) {
    listener();
  }
}

export function readStoredTheme(): ThemeMode | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return parseStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function readSystemPrefersDark(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function getActiveClientTheme(): ThemeMode {
  if (typeof document !== "undefined") {
    const attr = parseStoredTheme(
      document.documentElement.getAttribute("data-theme"),
    );
    if (attr !== null) {
      return attr;
    }
  }
  return resolveTheme(readStoredTheme(), readSystemPrefersDark());
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === "undefined") {
    return;
  }
  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.style.colorScheme = theme;
}

export function setUserTheme(theme: ThemeMode): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage may be unavailable in private contexts; still update document.
    }
  }
  applyThemeToDocument(theme);
  emitThemeChange();
}

export function subscribeTheme(listener: ThemeListener): () => void {
  themeListeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      themeListeners.delete(listener);
    };
  }

  const mediaQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  const handleMediaChange = (event: MediaQueryListEvent) => {
    if (readStoredTheme() === null) {
      applyThemeToDocument(event.matches ? "dark" : "light");
      emitThemeChange();
    }
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      const next = resolveTheme(event.newValue, readSystemPrefersDark());
      applyThemeToDocument(next);
      emitThemeChange();
    }
  };

  mediaQuery?.addEventListener("change", handleMediaChange);
  window.addEventListener("storage", handleStorage);

  return () => {
    themeListeners.delete(listener);
    mediaQuery?.removeEventListener("change", handleMediaChange);
    window.removeEventListener("storage", handleStorage);
  };
}
