import { describe, expect, it } from "vitest";
import {
  getThemeInitScript,
  parseStoredTheme,
  resolveTheme,
  THEME_STORAGE_KEY,
} from "./theme";

describe("theme", () => {
  it("parses valid stored theme values and ignores invalid ones", () => {
    expect(parseStoredTheme("light")).toBe("light");
    expect(parseStoredTheme("dark")).toBe("dark");
    expect(parseStoredTheme(null)).toBeNull();
    expect(parseStoredTheme(undefined)).toBeNull();
    expect(parseStoredTheme("")).toBeNull();
    expect(parseStoredTheme("system")).toBeNull();
  });

  it("prefers persisted choice over system prefers-color-scheme", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("falls back to prefers-color-scheme on first visit or invalid storage", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(null, false)).toBe("light");
    expect(resolveTheme("unexpected", true)).toBe("dark");
    expect(resolveTheme("unexpected", false)).toBe("light");
  });

  it("produces an inline head init script that sets data-theme without flicker", () => {
    const script = getThemeInitScript();
    expect(script).toContain(JSON.stringify(THEME_STORAGE_KEY));
    expect(script).toContain("prefers-color-scheme: dark");
    expect(script).toContain("data-theme");
    expect(script).toContain("colorScheme");

    // Verify the script executes cleanly against minimal browser globals
    const runInitScript = (stored: string | null, prefersDark: boolean) => {
      const attrs: Record<string, string> = {};
      const style: Record<string, string> = {};
      const mockWindow = {
        matchMedia: () => ({ matches: prefersDark }),
      };
      const mockDocument = {
        documentElement: {
          setAttribute: (name: string, value: string) => {
            attrs[name] = value;
          },
          style,
        },
      };
      const mockStorage = {
        getItem: (key: string) => (key === THEME_STORAGE_KEY ? stored : null),
      };

      const fn = new Function("window", "document", "localStorage", script);
      fn(mockWindow, mockDocument, mockStorage);
      return { attrs, style };
    };

    expect(runInitScript(null, true)).toEqual({
      attrs: { "data-theme": "dark" },
      style: { colorScheme: "dark" },
    });
    expect(runInitScript(null, false)).toEqual({
      attrs: { "data-theme": "light" },
      style: { colorScheme: "light" },
    });
    expect(runInitScript("light", true)).toEqual({
      attrs: { "data-theme": "light" },
      style: { colorScheme: "light" },
    });
    expect(runInitScript("dark", false)).toEqual({
      attrs: { "data-theme": "dark" },
      style: { colorScheme: "dark" },
    });
  });
});
