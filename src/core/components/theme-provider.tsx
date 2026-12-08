"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  isThemePreference,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from "./theme-utils";

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
}

const STORAGE_KEY = "personal-hub-theme";
const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyTheme(preference: ThemePreference, systemDark: boolean) {
  const root = document.documentElement;
  const resolvedTheme = resolveTheme(preference, systemDark);
  root.dataset.themePreference = preference;
  root.dataset.theme = resolvedTheme;
  root.classList.toggle("dark", resolvedTheme === "dark");
  document
    .getElementById("theme-color")
    ?.setAttribute("content", resolvedTheme === "dark" ? "#101611" : "#2d6a3e");
  return resolvedTheme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] =
    useState<ThemePreference>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");

  const setPreference = useCallback((nextPreference: ThemePreference) => {
    setPreferenceState(nextPreference);
    setResolvedTheme(
      applyTheme(
        nextPreference,
        window.matchMedia("(prefers-color-scheme: dark)").matches
      )
    );
    localStorage.setItem(STORAGE_KEY, nextPreference);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      console.error("Could not read the saved theme preference.", error);
    }
    const initialPreference = isThemePreference(stored) ? stored : "system";
    setPreferenceState(initialPreference);
    setResolvedTheme(applyTheme(initialPreference, media.matches));

    const handleSystemChange = (event: MediaQueryListEvent) => {
      if (document.documentElement.dataset.themePreference === "system") {
        setResolvedTheme(applyTheme("system", event.matches));
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      const nextPreference = isThemePreference(event.newValue)
        ? event.newValue
        : "system";
      setPreferenceState(nextPreference);
      setResolvedTheme(applyTheme(nextPreference, media.matches));
    };

    media.addEventListener("change", handleSystemChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      media.removeEventListener("change", handleSystemChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return (
    <ThemeContext.Provider
      value={{ preference, resolvedTheme, setPreference }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useThemePreference() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useThemePreference must be used inside ThemeProvider.");
  }
  return context;
}
