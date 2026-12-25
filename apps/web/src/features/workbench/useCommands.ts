import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  type Action,
  type Command,
  emptyScope,
  type Receipt,
  type Scope,
  type Snapshot,
  type Submit,
} from "./model";

type Operation = Pick<Command, "id" | "action"> & { origin: string; at: string };
type Outcome = { op: Operation; receipt: Receipt };
const storageKey = "workbench.pending";
const actions = {
  import: true,
  inspect: true,
  parse: true,
  collect: true,
  retry: true,
  time: true,
} satisfies Record<Action, true>;

function persist(op: Operation | null) {
  try {
    if (op) sessionStorage.setItem(storageKey, JSON.stringify(op));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // A storage restriction must not break in-tab tracking.
  }
}

function restore(): Operation | null {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (raw === null) return null;
    const op = JSON.parse(raw);
    if (
      typeof op?.id === "string" &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(op.id) &&
      typeof op.action === "string" &&
      Object.hasOwn(actions, op.action) &&
      typeof op.origin === "string" &&
      typeof op.at === "string" &&
      Object.keys(op).length === 4
    ) {
      return op;
    }
  } catch {
    // A malformed entry cannot identify a pending operation.
  }
  persist(null);
  return null;
}

export function useCommands({
  snapshot,
  scope,
  view,
  blocked,
  complete,
}: {
  snapshot?: Snapshot;
  scope: Scope;
  view: string;
  blocked: boolean;
  complete: (outcome: Outcome) => void;
}) {
  const [progress, setProgress] = useState<Action>();
  const [failure, report] = useState("");
  const [failedInspection, markFailed] = useState<Operation>();
  const [unknown, setUnknown] = useState(false);
  const [attempt, retry] = useState(0);
  const pending = useRef<Operation | null>(null);
  const lookupController = useRef<AbortController | null>(null);
  const [missing, setMissing] = useState<{ op: Operation; signal: AbortSignal }>();
  const lock = useRef<AbortController | null>(null);
  const handleReceipt = useEffectEvent(complete);
  const [outcome, setOutcome] = useState<Outcome>();
  const at = snapshot?.at;

  // A late receipt must not navigate a different view back to the original filters.
  useEffect(() => {
    markFailed((failed) =>
      failed && (failed.origin !== view || (at && at !== failed.at)) ? undefined : failed,
    );
    const op = pending.current;
    if (op?.action === "inspect" && (op.origin !== view || (at && op.at !== at))) {
      op.origin = "";
      persist(op);
    }
  }, [view, at]);

  useEffect(() => {
    if (outcome) handleReceipt(outcome);
  }, [outcome]);

  // A missing receipt is not permission to send the write again.
  useEffect(() => {
    if (attempt === 0) pending.current = restore();
    const op = pending.current;
    if (!op || lock.current) return;
    setUnknown(true);
    const controller = new AbortController();
    lookupController.current = controller;
    const { signal } = controller;
    async function lookup(op: Operation) {
      try {
        const response = await fetch(`/api/workbench?id=${encodeURIComponent(op.id)}`, {
          cache: "no-store",
          signal,
        });
        // Only the same-origin adapter's verified receipt error can enable manual release.
        if (response.status === 404) {
          const problem = await response.json();
          if (signal.aborted || pending.current !== op) return;
          if (problem?.code !== "NOT_FOUND") throw new Error();
          setMissing({ op, signal });
          report("未查到原操作回执，请先核对处理结果。");
          return;
        }
        if (!response.ok) throw new Error();
        const receipt: Receipt = await response.json();
        if (signal.aborted || pending.current !== op) return;
        pending.current = null;
        persist(null);
        setUnknown(false);
        if (!receipt.success && op.action === "inspect") {
          markFailed(op);
          report("");
        } else report(receipt.success ? "" : receipt.message);
        setOutcome({ op, receipt });
      } catch {
        if (!signal.aborted && pending.current === op) report("尚未查到操作回执，请稍后刷新核对。");
      }
    }
    lookup(op);
    return () => controller.abort();
  }, [attempt]);

  function reconcile() {
    if (!pending.current || lock.current) return;
    lookupController.current?.abort();
    setMissing(undefined);
    report("");
    retry((n) => n + 1);
  }

  function stopTracking() {
    if (
      !missing ||
      missing.signal.aborted ||
      pending.current !== missing.op ||
      lock.current ||
      blocked
    )
      return false;
    lookupController.current?.abort();
    pending.current = null;
    persist(null);
    setMissing(undefined);
    setUnknown(false);
    report("");
    return true;
  }

  const submit: Submit = async (
    action,
    { task = "", capture = "", at = "", upload, analysisMode = "mock" } = {},
  ) => {
    if ((action === "import") !== !!upload) return false;
    if (blocked || !snapshot || lock.current || pending.current) return false;
    if (analysisMode === "live" && action !== "parse") return false;
    const controller = new AbortController();
    lock.current = controller;
    report("");
    if (action === "inspect") markFailed(undefined);
    const { at: observedAt } = snapshot;
    try {
      setProgress(action);
      const command: Command = {
        ...(upload || action === "inspect" ? emptyScope : scope),
        id: crypto.randomUUID(),
        revision: upload?.revision ?? snapshot.revision,
        action,
        analysisMode:
          action === "parse" || action === "retry" || action === "collect" ? analysisMode : "none",
        task,
        capture,
        at,
      };
      const op = { id: command.id, action, origin: view, at: observedAt };
      pending.current = op;
      persist(op);
      const body = upload
        ? { command, file: upload.file, demo: upload.demo, digest: upload.digest }
        : command;
      const res = await fetch(upload ? "/api/workbench?confirm" : "/api/workbench", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      controller.signal.throwIfAborted();
      if (!res.ok) {
        if (res.status < 500) {
          pending.current = null;
          persist(null);
        }
        if (res.status === 403 && command.analysisMode === "live") {
          const problem = await res.json().catch(() => null);
          if (problem?.code === "LIVE_NOT_ALLOWED")
            throw new Error("Live 解析暂不可用，请刷新后核对模型配置和回答内容。");
        }
        throw new Error(
          upload
            ? res.status === 409
              ? "数据已变化，请重新校验文件。"
              : "导入未通过，请重新校验。"
            : res.status === 409
              ? "状态已变化，请刷新后核对。"
              : "未能确认操作结果，请先刷新状态。",
        );
      }
      const receipt: Receipt = await res.json();
      controller.signal.throwIfAborted();
      pending.current = null;
      persist(null);
      if (!receipt.success && action === "inspect") {
        markFailed(op);
        return false;
      }
      if (!receipt.success) throw new Error(receipt.message);
      setOutcome({ op, receipt });
      return true;
    } catch (e) {
      if (controller.signal.aborted) return false;
      const uncertain = !!pending.current;
      setUnknown(uncertain);
      report(
        uncertain
          ? "操作结果待确认，请刷新查询原操作。"
          : e instanceof Error
            ? e.message
            : "操作失败，请刷新后核对。",
      );
      return false;
    } finally {
      if (lock.current === controller) {
        lock.current = null;
        setProgress(undefined);
      }
    }
  };
  return {
    submit,
    progress,
    failure,
    inspectionFailed: failedInspection?.origin === view && failedInspection.at === at,
    unknown,
    clearFailure: () => report(""),
    reconcile,
    stopTracking: missing && !blocked ? stopTracking : undefined,
  };
}
