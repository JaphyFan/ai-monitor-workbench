"use client";

import {
  IconAlertTriangle,
  IconClock,
  IconHelpCircleStroked,
  IconRefresh,
  IconScan,
} from "@douyinfe/semi-icons";
import Layout from "@douyinfe/semi-ui/lib/es/layout";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, Select } from "@/shared/ui/Controls";
import { Toast } from "@/shared/ui/Toast";
import { MissingReceipt } from "./Common";
import { ImportView } from "./ImportView";
import { MetricHelp } from "./MetricHelp";
import { emptyScope, type Scope, type Snapshot, stamp, tasks } from "./model";
import { href, readScope, type TaskTarget, taskTarget } from "./navigation";
import { Range } from "./Range";
import { Config, Picker, Settings } from "./Setup";
import { WorkbenchSidebar } from "./Sidebar";
import { useCommands } from "./useCommands";
import { useSnapshot } from "./useSnapshot";
import { WorkbenchProvider } from "./WorkbenchProvider";

type Panel = "metrics" | "import" | "demo" | "config" | "settings" | "";

// Rendering only. Commands and settings always use the actual response.
const unpopulated: Snapshot = {
  hasData: false,
  busy: false,
  at: "",
  revision: 0,
  planned: 0,
  attempts: 0,
  captures: 0,
  analyses: 0,
  reports: 0,
  fixtures: 0,
  moments: [],
  dates: [],
  sources: [],
  assets: [],
  intents: [],
  rows: [],
  scan: null,
};

export function Workbench({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const scope = readScope(params);
  const scanId = params.get("scanId") ?? "";
  const monitoring = path === "/tasks";
  const target = monitoring ? taskTarget(params) : "all";
  const view = href(path, scope, scanId, target);
  const [panel, show] = useState<Panel>("");
  const [note, notice] = useState("");
  const [importResult, imported] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  const {
    snapshot: current,
    config,
    error,
    loading,
    refreshing,
    refreshNow,
    focusRefresh,
    reload,
    timeGeneration,
  } = useSnapshot(scope, scanId);
  const invalid = error.includes("筛选条件");
  const snapshot = invalid ? undefined : current;
  const readState = snapshot ? "ready" : error ? "unavailable" : "loading";
  const display =
    snapshot ??
    (config
      ? {
          ...unpopulated,
          assets: config.assets,
          sources: config.sources,
          dates: config.dates,
          at: config.at,
        }
      : unpopulated);
  const emptyRange =
    snapshot?.hasData && !snapshot.rows.length && Object.values(scope).some(Boolean);
  const unavailable = loading || !!error || !snapshot;
  const close = () => show("");
  function refreshWithoutScan() {
    if (scanId || target === "differences") {
      router.replace(href(path, scope, "", target === "differences" ? "all" : target), {
        scroll: false,
      });
      if (!scanId) reload();
    } else reload();
  }
  function changeTime() {
    close();
    router.replace(href(path, scope), { scroll: false });
    if (!scanId) reload();
  }
  const {
    submit,
    progress,
    failure,
    inspectionFailed,
    unknown,
    clearFailure,
    reconcile,
    stopTracking,
  } = useCommands({
    snapshot,
    scope,
    view,
    blocked: unavailable,
    complete({ op, receipt }) {
      if (!receipt.success) return;
      const { action, origin } = op;
      notice(receipt.message);
      // Keep explicit historical links pinned when another tab runs an inspection.
      channel.current?.postMessage(action);
      if (action === "time") return changeTime();
      if (action === "inspect") {
        if (origin === view && (!snapshot || op.at === snapshot.at)) {
          if (!receipt.scanId) {
            if (scanId) refreshWithoutScan();
            return;
          }
          router.replace(
            href(
              path,
              scope,
              receipt.scanId,
              snapshot && tasks(snapshot).length ? "recovery" : "all",
            ),
            { scroll: false },
          );
          return;
        }
        if (!scanId) reload();
        notice("全量巡检已完成。");
        return;
      }
      if (action === "import") {
        imported(receipt.message);
        return refreshWithoutScan();
      }
      reload();
    },
  });
  const blocked = unavailable || !!progress || unknown;
  const endTracking =
    stopTracking &&
    (() => {
      if (!stopTracking()) return;
      close();
      reload();
      notice("已结束跟踪，原操作未取消。请先核对最新状态。");
    });
  const refresh = () => {
    if (unknown) reconcile();
    else clearFailure();
    refreshNow();
  };
  const onMessage = useEffectEvent((action: string) => {
    if (action === "time") changeTime();
    else if (action === "import") refreshWithoutScan();
    else if (action === "inspect" && !scanId) reload();
    else if (action === "collect" || action === "retry" || action === "parse") reload();
  });
  useEffect(() => {
    const messages =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("offline-monitor");
    channel.current = messages;
    if (messages) messages.onmessage = ({ data }) => onMessage(data);
    window.addEventListener("focus", focusRefresh);
    return () => {
      messages?.close();
      channel.current = null;
      window.removeEventListener("focus", focusRefresh);
    };
  }, [focusRefresh]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => notice(""), 3500);
    return () => clearTimeout(timer);
  }, [note]);
  const change = (next: Scope) => {
    close();
    if (!unknown) clearFailure();
    router.push(href(path, next), { scroll: false });
  };
  const setPlatform = (platform: string) => change({ ...scope, platform });
  const tasksHref = (target?: TaskTarget) => href("/tasks", scope, scanId, target);
  const readError =
    error && !invalid && config
      ? snapshot
        ? "刷新失败，当前显示上次读取的结果。"
        : "当前范围的数据暂不可用，请检查本地服务。"
      : error;
  const message = unknown ? failure || "正在核对操作回执…" : readError || failure;
  const issueLabel =
    !unknown && error && !invalid
      ? snapshot
        ? "当前显示上次读取的结果"
        : config
          ? "当前范围的数据暂不可用"
          : "无法读取工作台"
      : message;
  const importing = progress === "import";
  function openImport(demo: boolean) {
    // Let Semi restore the sidebar trigger before the next modal captures its return focus.
    flushSync(close);
    if (!importing && !unknown) {
      imported("");
      clearFailure();
    }
    show(demo ? "demo" : "import");
  }
  return (
    <Layout hasSider className="board shell">
      <WorkbenchSidebar
        monitoring={monitoring}
        overviewHref={href("/", scope, scanId)}
        tasksHref={tasksHref()}
        open={show}
      />
      <main className={monitoring ? "workspace" : "workspace home"}>
        <Layout.Header className="pageHead">
          <div className="pageTitle">
            <h1>{monitoring ? "任务监测" : "监测总览"}</h1>
            <Button
              variant="iconButton"
              className="metricHelp"
              aria-label="指标说明"
              aria-haspopup="dialog"
              onClick={() => show("metrics")}
            >
              <IconHelpCircleStroked aria-hidden />
              <span className="metricHelpLabel">指标说明</span>
            </Button>
          </div>
          {monitoring && (
            <div
              className="actions"
              inert={panel === "settings"}
              aria-hidden={panel === "settings"}
            >
              <Button variant="primary" disabled={blocked} onClick={() => submit("inspect")}>
                <IconScan aria-hidden />
                {progress === "inspect" ? "巡检中…" : "运行巡检"}
              </Button>
            </div>
          )}
        </Layout.Header>
        {note && !message && <Toast close={() => notice("")}>{note}</Toast>}
        <div className="scopeBar">
          <fieldset className="tools" aria-label="筛选范围">
            <Picker
              s={display}
              selected={scope.asset}
              choose={(asset) => change({ ...scope, asset })}
            />
            <Select
              aria-label="选择平台"
              placeholder={scope.platform || "全部平台"}
              value={scope.platform}
              onChange={setPlatform}
            >
              <Select.Option value="">全部平台</Select.Option>
              {display.sources
                .filter((c) => c.enabled)
                .map((c) => (
                  <Select.Option key={c.platform} value={c.platform}>
                    {c.platform}
                  </Select.Option>
                ))}
            </Select>
            <Range scope={scope} dates={display.dates} at={snapshot?.at} apply={change} />
            {emptyRange && !message && <small role="status">筛选范围内无任务</small>}
            <Button
              variant={invalid || emptyRange ? "link" : "textOnly"}
              onClick={() => change(emptyScope)}
            >
              {invalid ? "重置筛选" : "重置"}
            </Button>
          </fieldset>
          <div className="asOf">
            <small className="simTime">
              <IconClock aria-hidden />
              数据截至 {stamp(snapshot?.at)}
            </small>
            {readState === "loading" && (
              <span className="sr-only" role="status">
                正在读取工作台数据…
              </span>
            )}
            <div className="refreshControls">
              {message && (
                <span role="alert" className="refreshIssue">
                  <IconAlertTriangle aria-hidden />
                  <span title={message}>{issueLabel}</span>
                </span>
              )}
              <Button
                variant="iconButton"
                className="refreshButton"
                aria-label={message ? "刷新状态" : "刷新工作台"}
                title={message ? "刷新状态" : "刷新工作台"}
                aria-busy={refreshing}
                onClick={refresh}
              >
                <IconRefresh aria-hidden spin={refreshing} />
              </Button>
            </div>
          </div>
        </div>
        {endTracking && !panel && <MissingReceipt stopTracking={endTracking} />}
        <WorkbenchProvider
          key={`${href(path, scope, "", target)}:${timeGeneration}`}
          value={{
            snapshot: display,
            readState,
            scope,
            setPlatform,
            tasksHref,
            taskTarget: target,
            submit,
            blocked,
            commandFailure: failure,
            stopTracking: endTracking,
            inspectionFailed,
            refresh,
          }}
        >
          {children}
        </WorkbenchProvider>
        {panel === "metrics" && <MetricHelp monitoring={monitoring} close={close} />}
        {(panel === "import" || panel === "demo") && (
          <ImportView
            s={config}
            close={close}
            demo={panel === "demo"}
            run={(upload) => submit("import", { upload })}
            busy={importing}
            disabled={blocked}
            result={importResult}
            error={message}
            clearFailure={clearFailure}
            refresh={refresh}
            unknown={unknown}
            stopTracking={endTracking}
          />
        )}
        {panel === "config" && <Config close={close} />}
        {panel === "settings" && (
          <Settings
            key={config?.at}
            loadDemo={() => openImport(true)}
            loadFile={() => openImport(false)}
            importing={importing}
            s={config}
            close={close}
            submit={submit}
            lookup={unknown ? refresh : undefined}
            stopTracking={endTracking}
            blocked={blocked}
          />
        )}
      </main>
    </Layout>
  );
}
