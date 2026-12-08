"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Monitor, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import {
  GlassPopover,
  GlassPopoverContent,
  GlassPopoverDescription,
  GlassPopoverTitle,
  GlassPopoverTrigger,
} from "@/components/liquid-glass/glass-popover";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import {
  useThemePreference,
} from "@/core/components/theme-provider";
import type { ThemePreference } from "./theme-utils";

const themeOptions = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
] as const;

export function ThemeControl() {
  const { preference, resolvedTheme, setPreference } = useThemePreference();
  const CurrentIcon =
    preference === "system"
      ? Monitor
      : resolvedTheme === "dark"
        ? Moon
        : Sun;

  function handlePreferenceChange(nextPreference: ThemePreference) {
    try {
      setPreference(nextPreference);
    } catch (error) {
      console.error("Could not save the theme preference.", error);
      toast.error("Tema alterado, mas não foi possível salvar a preferência.");
    }
  }

  return (
    <GlassPopover>
      <GlassPopoverTrigger
        aria-label={`Tema: ${preference === "system" ? "sistema" : preference === "dark" ? "escuro" : "claro"}`}
        className="!h-9 !w-9 !px-0 rounded-lg !border-border !bg-surface-glass/80 !text-content"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={`${preference}-${resolvedTheme}`}
            initial={{ opacity: 0, rotate: -45, scale: 0.8 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 45, scale: 0.8 }}
            transition={{ duration: 0.16 }}
            aria-hidden="true"
            className="inline-flex"
          >
            <CurrentIcon className="h-4 w-4" />
          </motion.span>
        </AnimatePresence>
      </GlassPopoverTrigger>
      <GlassPopoverContent className="w-72">
        <GlassPopoverTitle className="text-content">
          Aparência
        </GlassPopoverTitle>
        <GlassPopoverDescription className="text-content-muted">
          Automático ou fixo.
        </GlassPopoverDescription>
        <GlassTabs<ThemePreference>
          aria-label="Tema de cores"
          value={preference}
          onValueChange={handlePreferenceChange}
          size="sm"
          highlightClassName="bg-brand-soft"
          className="w-full justify-between"
          options={themeOptions}
        />
      </GlassPopoverContent>
    </GlassPopover>
  );
}
