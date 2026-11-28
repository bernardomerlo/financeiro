type NavListener = (active: boolean) => void;

const listeners = new Set<NavListener>();
let activeReasons = new Set<string>();
let safetyTimer: number | null = null;

function notify() {
  const active = activeReasons.size > 0;
  for (const listener of listeners) {
    listener(active);
  }
}

export function startNavProgress(reason = "route") {
  if (typeof window === "undefined") return;
  activeReasons.add(reason);
  if (safetyTimer !== null) {
    window.clearTimeout(safetyTimer);
  }
  safetyTimer = window.setTimeout(() => {
    activeReasons.clear();
    safetyTimer = null;
    notify();
  }, 12_000);
  notify();
}

export function stopNavProgress(reason?: string) {
  if (typeof window === "undefined") return;
  if (reason) {
    activeReasons.delete(reason);
  } else {
    activeReasons.clear();
  }
  if (activeReasons.size === 0 && safetyTimer !== null) {
    window.clearTimeout(safetyTimer);
    safetyTimer = null;
  }
  notify();
}

export function clearAllNavProgress() {
  if (typeof window === "undefined") return;
  if (activeReasons.size === 0) return;
  activeReasons = new Set<string>();
  if (safetyTimer !== null) {
    window.clearTimeout(safetyTimer);
    safetyTimer = null;
  }
  notify();
}

export function subscribeNavProgress(listener: NavListener): () => void {
  listeners.add(listener);
  listener(activeReasons.size > 0);
  return () => {
    listeners.delete(listener);
  };
}
