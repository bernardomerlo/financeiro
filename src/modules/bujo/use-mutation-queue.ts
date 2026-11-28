"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Serializes mutations sequentially in FIFO order so rapid optimistic UI clicks
 * never race out-of-order on the database, while rolling back exact state if
 * any server persistence fails.
 */
export function useSerializedMutationQueue() {
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const [inFlightCount, setInFlightCount] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    if (inFlightCount === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [inFlightCount]);

  const waitForIdle = useCallback(() => queueRef.current, []);

  const enqueue = useCallback(
    <T,>(opts: {
      run: () => Promise<T>;
      rollback?: () => void;
      errorMessage: string;
      onSuccess?: (result: T) => void;
    }): Promise<void> => {
      setInFlightCount((c) => c + 1);
      setLastError(null);

      const nextTask = queueRef.current.then(async () => {
        try {
          const result = await opts.run();
          opts.onSuccess?.(result);
        } catch (err) {
          console.error("[BuJo Mutation Queue Error]:", err);
          opts.rollback?.();
          const msg =
            err instanceof Error && err.message
              ? `${opts.errorMessage} (${err.message})`
              : opts.errorMessage;
          setLastError(msg);
          toast.error(msg);
        } finally {
          setInFlightCount((c) => Math.max(0, c - 1));
        }
      });

      queueRef.current = nextTask;
      return nextTask;
    },
    []
  );

  return {
    enqueue,
    waitForIdle,
    isSyncing: inFlightCount > 0,
    inFlightCount,
    lastError,
  };
}
