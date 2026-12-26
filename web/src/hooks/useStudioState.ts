import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchStudioState, StudioApiError } from '../api/client';
import type { StudioState, Task } from '../types/studio';

const POLL_INTERVAL_MS = 10_000;

export interface UseStudioStateResult {
  state: StudioState | null;
  isInitialLoading: boolean;
  isRefreshing: boolean;
  fetchError: string | null;
  lastSyncedAt: Date | null;
  refresh: () => Promise<void>;
  prependTask: (task: Task) => void;
}

export function useStudioState(): UseStudioStateResult {
  const [state, setState] = useState<StudioState | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const inFlightRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const mountedRef = useRef(true);
  const timerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const optimisticTasksRef = useRef<Map<string, { task: Task; addedAt: number }>>(new Map());

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleNext = useCallback(
    (fn: () => void) => {
      clearTimer();
      timerRef.current = window.setTimeout(fn, POLL_INTERVAL_MS);
    },
    [clearTimer],
  );

  const executeFetch = useCallback(async (manual = false) => {
    if (!mountedRef.current || (!manual && document.hidden)) return;
    if (inFlightRef.current) {
      pendingRefreshRef.current ||= manual;
      return;
    }
    inFlightRef.current = true;
    pendingRefreshRef.current = false;
    clearTimer();
    setIsRefreshing(true);

    const requestStartedAt = Date.now();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const nextState = await fetchStudioState(controller.signal, manual);
      if (!mountedRef.current) return;

      // Preserve any task created while this GET was already in-flight so it doesn't flicker away
      const mergedTasks = [...nextState.tasks];
      const existingIds = new Set(mergedTasks.map((t) => t.id));
      for (const [id, entry] of optimisticTasksRef.current.entries()) {
        if (existingIds.has(id) || Date.now() - entry.addedAt > 15_000) {
          optimisticTasksRef.current.delete(id);
        } else if (entry.addedAt >= requestStartedAt) {
          mergedTasks.unshift(entry.task);
        }
      }

      setState({
        ...nextState,
        tasks: mergedTasks.slice(0, 100),
      });
      setFetchError(null);
      setLastSyncedAt(new Date());
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const message =
        err instanceof StudioApiError
          ? err.message
          : '无法获取 DualAI Studio 状态，请检查服务是否正常';
      setFetchError(message);
    } finally {
      inFlightRef.current = false;
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (mountedRef.current) {
        setIsInitialLoading(false);
        setIsRefreshing(false);
        if (pendingRefreshRef.current) {
          pendingRefreshRef.current = false;
          void executeFetch(true);
        } else if (!document.hidden) {
          scheduleNext(() => {
            void executeFetch();
          });
        }
      }
    }
  }, [clearTimer, scheduleNext]);

  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      if (document.hidden) clearTimer();
      else void executeFetch();
    };
    document.addEventListener('visibilitychange', onVisibility);
    void executeFetch();

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      mountedRef.current = false;
      clearTimer();
      abortRef.current?.abort();
    };
  }, [clearTimer, executeFetch]);

  const refresh = useCallback(async () => {
    await executeFetch(true);
  }, [executeFetch]);

  const prependTask = useCallback((task: Task) => {
    if (task.id) {
      optimisticTasksRef.current.set(task.id, { task, addedAt: Date.now() });
    }
    setState((prev) => {
      if (!prev) return prev;
      const filtered = prev.tasks.filter((t) => t.id !== task.id);
      return {
        ...prev,
        tasks: [task, ...filtered].slice(0, 100),
      };
    });
  }, []);

  return {
    state,
    isInitialLoading,
    isRefreshing,
    fetchError,
    lastSyncedAt,
    refresh,
    prependTask,
  };
}
