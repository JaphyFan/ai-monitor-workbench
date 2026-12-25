import { useCallback, useEffect, useRef, useState } from "react";
import { getData, type Scope, type Snapshot } from "./model";

const FOCUS_INTERVAL = 5_000;
const FIRST_RETRY = 3_000;
const MAX_RETRY = 30_000;

// Only server criteria trigger a new read. Navigating between pages reuses this snapshot.
export function useSnapshot(scope: Scope, scanId: string, offline: boolean) {
  const { asset, platform, from, to } = scope;
  const scopeKey = JSON.stringify([asset, platform, from, to]);
  const key = JSON.stringify([scopeKey, scanId]);
  const [result, setResult] = useState<{
    key: string;
    scopeKey: string;
    timeGeneration: number;
    data: Snapshot;
  }>();
  const [problem, setProblem] = useState<{ key: string; message: string }>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);
  const nextFocus = useRef(Infinity);
  const [tick, setTick] = useState(0);
  // Writes always invalidate the preceding read. UI requests can share it.
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const refreshNow = useCallback(() => {
    if (!inFlight.current) reload();
  }, [reload]);
  const focusRefresh = useCallback(() => {
    if (Date.now() >= nextFocus.current) refreshNow();
  }, [refreshNow]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: tick invalidates a read without changing its scope.
  useEffect(() => {
    if (offline) {
      setRefreshing(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    let retryDelay = FIRST_RETRY;
    async function read() {
      inFlight.current = true;
      nextFocus.current = Infinity;
      setRefreshing(true);
      try {
        const data = await getData<Snapshot>({ asset, platform, from, to, scanId }, signal);
        if (signal.aborted) return;
        setResult((previous) => ({
          key,
          scopeKey,
          data,
          timeGeneration: previous
            ? previous.timeGeneration + Number(previous.data.at !== data.at)
            : 0,
        }));
        setProblem(undefined);
        retryDelay = FIRST_RETRY;
        if (data.busy) timer = window.setTimeout(read, 450);
        else nextFocus.current = Date.now() + FOCUS_INTERVAL;
      } catch (e) {
        if (signal.aborted) return;
        // A rejected scope cannot supply rows during a subsequent retry.
        const invalid = e instanceof Error && e.message.includes("筛选条件");
        if (invalid) {
          setResult((old) =>
            old?.scopeKey === scopeKey ? { ...old, key: "", scopeKey: "" } : old,
          );
        } else {
          timer = window.setTimeout(read, retryDelay);
          retryDelay = Math.min(MAX_RETRY, retryDelay * 2);
        }
        setProblem({
          key,
          message: invalid ? e.message : "无法读取工作台，请检查本地业务服务后重试。",
        });
      } finally {
        if (!signal.aborted) {
          inFlight.current = false;
          setRefreshing(false);
          setLoading(false);
        }
      }
    }
    setLoading(true);
    read();
    return () => {
      controller.abort();
      nextFocus.current = Infinity;
      inFlight.current = false;
      window.clearTimeout(timer);
    };
  }, [key, scopeKey, asset, platform, from, to, scanId, offline, tick]);
  // Dropping an obsolete scan keeps the list mounted only within the same scope.
  const clearingScan = !scanId && result?.scopeKey === scopeKey && result.key !== key;
  const snapshot = clearingScan
    ? { ...result.data, scan: null }
    : result?.key === key
      ? result.data
      : undefined;
  const error = problem?.key === key ? problem.message : "";
  return {
    snapshot,
    config: result?.data,
    timeGeneration: result?.timeGeneration ?? 0,
    error,
    loading: loading || ((!snapshot || clearingScan) && !error),
    refreshing: !offline && refreshing,
    focusRefresh,
    refreshNow,
    reload,
  };
}
