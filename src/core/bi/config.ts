/**
 * BI configuration (RN-22..RN-30). Stored as JSON strings in `settings` (key/value).
 * Pure module: safe to import from client and server.
 */

export const BI_SETTING_KEYS = {
  vitalityWeights: "bi_vitality_weights",
  tagBudgets: "finance_tag_budgets",
  healthGoals: "health_goals",
  libraryGoals: "library_goals",
  ticketSla: "ticket_sla_business_days",
} as const;

export interface VitalityWeights {
  finance: number;
  health: number;
  bujo: number;
  library: number;
  knowledge: number;
}

export interface HealthGoals {
  sleepMinutes: number; // 450 = 7h30
  sleepScore: number; // >= 75 good
  sleepScoreExcellent: number; // >= 85
  bedtimeTarget: string; // "23:00"
  gymPerWeek: number;
  cardioPerWeek: number;
  vitaminPerWeek: number;
  activeDaysPerWeek: number;
}

export interface LibraryGoals {
  booksPerYear: number;
  pagesPerDay: number;
}

export interface TicketSlaConfig {
  todo: number; // business days
  dev: number;
  hom: number;
  bgParentDev: number;
  forgottenCalendarDays: number;
}

export interface TagBudgetEntry {
  monthlyLimit?: number;
  essentiality?: "essential" | "lifestyle";
}

export type TagBudgets = Record<string, TagBudgetEntry>;

export const DEFAULT_VITALITY_WEIGHTS: VitalityWeights = {
  finance: 25,
  health: 25,
  bujo: 20,
  library: 15,
  knowledge: 15,
};

export const DEFAULT_HEALTH_GOALS: HealthGoals = {
  sleepMinutes: 450,
  sleepScore: 75,
  sleepScoreExcellent: 85,
  bedtimeTarget: "23:00",
  gymPerWeek: 4,
  cardioPerWeek: 3,
  vitaminPerWeek: 7,
  activeDaysPerWeek: 5,
};

export const DEFAULT_LIBRARY_GOALS: LibraryGoals = {
  booksPerYear: 12,
  pagesPerDay: 20,
};

export const DEFAULT_TICKET_SLA: TicketSlaConfig = {
  todo: 3,
  dev: 5,
  hom: 7,
  bgParentDev: 10,
  forgottenCalendarDays: 7,
};

/** Fixed analytical thresholds agreed in the interviews (RN-23..RN-30). */
export const BI_THRESHOLDS = {
  microSpendMax: 40, // R$ — "efeito goteira"
  rigidityYellowPct: 55,
  rigidityRedPct: 70,
  anomalyDriftPct: 20, // > +20% vs 3M average / recurring base
  untaggedWarnPct: 15,
  socialJetlagWarnMin: 60,
  socialJetlagAlertMin: 90,
  syncWarnHours: 24,
  syncCriticalHours: 36,
  sleepDropPoints: 10,
  acwrWarn: 1.3,
  acwrRisk: 1.5,
  acwrMinHistoryDays: 21,
  zombieTaskAgeDays: 7,
  zombieTaskMigrations: 3,
  cancelRateWarnPct: 25,
  bookStagnantDays: 14,
  minSampleSignal: 7,
  minSampleFull: 14,
  minBucketFull: 5,
  minBucketSignal: 3,
} as const;

function safeParse<T>(raw: string | undefined | null): Partial<T> | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Partial<T>) : null;
  } catch {
    return null;
  }
}

function pickNumbers<T extends object>(
  defaults: T,
  parsed: Partial<T> | null
): T {
  const out = { ...defaults } as Record<string, unknown>;
  if (!parsed) return out as T;
  for (const key of Object.keys(defaults)) {
    const incoming = (parsed as Record<string, unknown>)[key];
    const base = (defaults as Record<string, unknown>)[key];
    if (typeof base === "number") {
      if (typeof incoming === "number" && Number.isFinite(incoming) && incoming >= 0) {
        out[key] = incoming;
      }
    } else if (typeof base === "string" && typeof incoming === "string" && incoming) {
      out[key] = incoming;
    }
  }
  return out as T;
}

/** Normalizes weights so they always sum to 100 (sliders in settings). */
export function normalizeVitalityWeights(w: VitalityWeights): VitalityWeights {
  const total = w.finance + w.health + w.bujo + w.library + w.knowledge;
  if (total <= 0) return { ...DEFAULT_VITALITY_WEIGHTS };
  const f = 100 / total;
  return {
    finance: w.finance * f,
    health: w.health * f,
    bujo: w.bujo * f,
    library: w.library * f,
    knowledge: w.knowledge * f,
  };
}

export function parseVitalityWeights(raw?: string | null): VitalityWeights {
  return normalizeVitalityWeights(
    pickNumbers(DEFAULT_VITALITY_WEIGHTS, safeParse<VitalityWeights>(raw))
  );
}

export function parseHealthGoals(raw?: string | null): HealthGoals {
  return pickNumbers(DEFAULT_HEALTH_GOALS, safeParse<HealthGoals>(raw));
}

export function parseLibraryGoals(raw?: string | null): LibraryGoals {
  return pickNumbers(DEFAULT_LIBRARY_GOALS, safeParse<LibraryGoals>(raw));
}

export function parseTicketSla(raw?: string | null): TicketSlaConfig {
  return pickNumbers(DEFAULT_TICKET_SLA, safeParse<TicketSlaConfig>(raw));
}

export function parseTagBudgets(raw?: string | null): TagBudgets {
  const parsed = safeParse<TagBudgets>(raw);
  if (!parsed) return {};
  const out: TagBudgets = {};
  for (const [tag, entry] of Object.entries(parsed)) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as TagBudgetEntry;
    const clean: TagBudgetEntry = {};
    if (typeof e.monthlyLimit === "number" && e.monthlyLimit > 0) {
      clean.monthlyLimit = e.monthlyLimit;
    }
    if (e.essentiality === "essential" || e.essentiality === "lifestyle") {
      clean.essentiality = e.essentiality;
    }
    out[tag] = clean;
  }
  return out;
}

export interface BiConfig {
  vitalityWeights: VitalityWeights;
  healthGoals: HealthGoals;
  libraryGoals: LibraryGoals;
  ticketSla: TicketSlaConfig;
  tagBudgets: TagBudgets;
}

export function parseBiConfig(settingsMap: Map<string, string>): BiConfig {
  return {
    vitalityWeights: parseVitalityWeights(settingsMap.get(BI_SETTING_KEYS.vitalityWeights)),
    healthGoals: parseHealthGoals(settingsMap.get(BI_SETTING_KEYS.healthGoals)),
    libraryGoals: parseLibraryGoals(settingsMap.get(BI_SETTING_KEYS.libraryGoals)),
    ticketSla: parseTicketSla(settingsMap.get(BI_SETTING_KEYS.ticketSla)),
    tagBudgets: parseTagBudgets(settingsMap.get(BI_SETTING_KEYS.tagBudgets)),
  };
}
