"use client";

import { useEffect, useState } from "react";
import { type Detail, getData } from "./model";

// A historical analysis can refer to a different capture than the latest successful attempt.
export function resolveVersion(detail: Detail, version?: number) {
  const { row, versions, captures } = detail;
  const selected = version ?? (row.version || versions.at(-1)?.value.result_version);
  const check = versions.find((v) => v.value.result_version === selected);
  const result = check?.value;
  const captureId = selected == null ? row.capture : result?.capture_id;
  const capture = captures.find((c) => c.capture_id === captureId);
  return { check, result, capture };
}

export function useTaskDetail(task: string, revision: number) {
  const [attempt, reload] = useState(0);
  const [state, set] = useState<{ key: string; detail: Detail | null; error: string }>();
  const key = JSON.stringify([task, revision, attempt]);
  useEffect(() => {
    if (!task) return;
    const controller = new AbortController();
    const { signal } = controller;
    getData<Detail>({ task }, signal)
      .then((detail) => {
        if (!signal.aborted) set({ key, detail, error: "" });
      })
      .catch(() => {
        if (!signal.aborted) set({ key, detail: null, error: "读取任务详情失败，请重试。" });
      });
    return () => controller.abort();
  }, [task, key]);
  const current = state?.key === key ? state : undefined;
  return {
    detail: current?.detail ?? null,
    previousDetail: !current && state?.detail?.row.key === task ? state.detail : null,
    loading: !!task && !current,
    error: current?.error ?? "",
    retry: () => reload((n) => n + 1),
  };
}
