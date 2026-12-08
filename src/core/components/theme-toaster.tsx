"use client";

import { Toaster } from "sonner";
import { useThemePreference } from "./theme-provider";

export function ThemeToaster() {
  const { resolvedTheme } = useThemePreference();
  return (
    <Toaster
      position="top-center"
      richColors
      closeButton
      theme={resolvedTheme}
    />
  );
}
