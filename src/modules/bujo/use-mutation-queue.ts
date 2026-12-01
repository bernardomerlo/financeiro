"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export interface SerializedMutationOptions<T> {
  run: () => Promise<T>;
  rollback?: () => void;
  errorMessage: string;
  onSuccess?: (result: T) => void;
}

export interface SerializedMutationQueue {
  enqueue: <T>(opts: SerializedMutationOptions<T>) => Promise<void>;
  waitForIdle: () => Promise<void>;
  getPendingCount: () => number;
}

/**
 * Pure FIFO mutation queue factory.
 * `waitForIdle()` loops until `pending === 0`, even when new mutations are
 * enqueued while an earlier mutation is still in flight.
 */
export function createSerializedMutationQueue(hooks?: {
  onPendingChange?: (count: number) => void;
  onError?: (msg: string | null) => void;
}): SerializedMutationQueue {
  let queue: Promise<void> = Promise.resolve();
  let pending = 0;

  const waitForIdle = async (): Promise<void> => {
    while (pending > 0) {
      const tail = queue;
      await tail;
      if (tail === queue && pending > 0) {
        await Promise.resolve();
        if (tail === queue) break;
      }
    }
  };

  const enqueue = <T,>(opts: SerializedMutationOptions<T>): Promise<void> => {
    pending += 1;
    hooks?.onPendingChange?.(pending);
    hooks?.onError?.(null);

    const nextTask = queue.then(async () => {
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
        hooks?.onError?.(msg);
      } finally {
        pending = Math.max(0, pending - 1);
        hooks?.onPendingChange?.(pending);
      }
    });

    queue = nextTask;
    return nextTask;
  };

  const getPendingCount = () => pending;

  return {
    enqueue,
    waitForIdle,
    getPendingCount,
  };
}

/**
 * Serializes mutations sequentially in FIFO order so rapid optimistic UI clicks
 * never race out-of-order on the database, while rolling back exact state if
 * any server persistence fails.
 */
export function useSerializedMutationQueue() {
  const [inFlightCount, setInFlightCount] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const queueInstanceRef = useRef<SerializedMutationQueue | null>(null);

  if (queueInstanceRef.current === null) {
    queueInstanceRef.current = createSerializedMutationQueue({
      onPendingChange: (count) => {
        setInFlightCount(count);
      },
      onError: (msg) => {
        setLastError(msg);
        if (msg) {
          toast.error(msg);
        }
      },
    });
  }

  useEffect(() => {
    if (inFlightCount === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [inFlightCount]);

  const waitForIdle = useCallback(
    () => queueInstanceRef.current!.waitForIdle(),
    []
  );

  const enqueue = useCallback(
    <T,>(opts: SerializedMutationOptions<T>): Promise<void> =>
      queueInstanceRef.current!.enqueue(opts),
    []
  );

  const getPendingCount = useCallback(
    () => queueInstanceRef.current!.getPendingCount(),
    []
  );

  return {
    enqueue,
    waitForIdle,
    getPendingCount,
    isSyncing: inFlightCount > 0,
    inFlightCount,
    lastError,
  };
}
