"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import {
  getActiveClientTheme,
  setUserTheme,
  subscribeTheme,
  type ThemeMode,
} from "./theme";

function getServerThemeSnapshot(): ThemeMode | null {
  return null;
}

export function ThemeToggle() {
  const activeTheme = useSyncExternalStore<ThemeMode | null>(
    subscribeTheme,
    getActiveClientTheme,
    getServerThemeSnapshot,
  );

  return (
    <div
      role="group"
      aria-label="Tema da interface"
      className="theme-pill"
    >
      <button
        type="button"
        data-theme-option="light"
        data-active={activeTheme === "light" ? "true" : undefined}
        aria-pressed={activeTheme === null ? undefined : activeTheme === "light"}
        aria-label="Tema claro"
        title="Tema claro"
        onClick={() => setUserTheme("light")}
        className="theme-pill-btn theme-option-light h-10 w-10 sm:h-8 sm:w-9"
      >
        <Sun
          className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5"
          aria-hidden="true"
        />
      </button>

      <button
        type="button"
        data-theme-option="dark"
        data-active={activeTheme === "dark" ? "true" : undefined}
        aria-pressed={activeTheme === null ? undefined : activeTheme === "dark"}
        aria-label="Tema escuro"
        title="Tema escuro"
        onClick={() => setUserTheme("dark")}
        className="theme-pill-btn theme-option-dark h-10 w-10 sm:h-8 sm:w-9"
      >
        <Moon
          className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}
