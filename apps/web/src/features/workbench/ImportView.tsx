import { IconFile, IconUpload } from "@douyinfe/semi-icons";
import Collapse from "@douyinfe/semi-ui/lib/es/collapse";
import Table from "@douyinfe/semi-ui/lib/es/table";
import { useEffect, useRef, useState } from "react";
import { Button, Select } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { Callout } from "@/shared/ui/Feedback";
import { MissingReceipt } from "./Common";
import type { ImportPreview, Snapshot, Upload } from "./model";
import { Config } from "./Setup";

type Props = {
  s?: Snapshot;
  demo: boolean;
  close: () => void;
  run: (upload: Upload) => void;
  refresh: () => void;
  clearFailure: () => void;
  busy: boolean;
  result: string;
  error: string;
  disabled: boolean;
  unknown: boolean;
  stopTracking?: () => void;
};

const labels = new Map([
  ["connectors", "采集平台"],
  ["assets", "监测对象"],
  ["intents", "提问"],
  ["expected_tasks", "应有任务"],
  ["task_attempts", "执行尝试"],
  ["collection_records", "采集回答"],
  ["analysis_results", "预置分析"],
  ["metric_snapshots", "报表快照"],
  ["recovery_fixtures", "补采样本"],
]);

function Preview({ data, done }: { data: ImportPreview; done: boolean }) {
  const [reason, filter] = useState("");
  const reasons = new Set(data.skipped.map((item) => item.reason));
  const skipped = reason ? data.skipped.filter((item) => item.reason === reason) : data.skipped;
  return (
    <>
      <div className="plan">
        <div>
          <small>文件记录</small>
          <strong>{data.added + data.skipped.length}</strong>
        </div>
        <div>
          <small>文件任务</small>
          <strong>{data.planned}</strong>
        </div>
        <div>
          <small>跳过记录</small>
          <strong>{data.skipped.length}</strong>
        </div>
        <div>
          <small>{done ? "已新增" : "预计新增"}</small>
          <strong>{data.added}</strong>
        </div>
      </div>
      <div className="importHeading">
        <h3>{done ? "导入结果" : "导入预览"}</h3>
        <small>
          业务日期 {data.from} 至 {data.to}
        </small>
      </div>
      <Table
        className="importTable"
        rowKey="section"
        size="small"
        pagination={false}
        columns={[
          { title: "数据类型", dataIndex: "name" },
          { title: "文件记录", dataIndex: "total", align: "right" },
          { title: "新增", dataIndex: "added", align: "right" },
          { title: "跳过", dataIndex: "skipped", align: "right" },
        ]}
        dataSource={data.counts.map(({ section, total, added }) => ({
          section,
          name: labels.get(section) ?? section,
          total,
          added,
          skipped: total - added,
        }))}
      />
      {data.skipped.length > 0 && (
        <Collapse className="skipDetails" motion={false} lazyRender>
          <Collapse.Panel itemKey="skipped" header={`查看跳过明细（${data.skipped.length} 条）`}>
            <div className="importHeading">
              <Select aria-label="筛选跳过原因" value={reason} onChange={filter}>
                <Select.Option value="">全部跳过原因</Select.Option>
                {[...reasons].map((value) => (
                  <Select.Option key={value} value={value}>
                    {value}
                  </Select.Option>
                ))}
              </Select>
              <small>共 {skipped.length} 条</small>
            </div>
            <Table
              className="importTable"
              size="small"
              pagination={false}
              columns={[
                { title: "数据类型", dataIndex: "name", width: "24%" },
                {
                  title: "记录标识",
                  dataIndex: "recordId",
                  render: (value: string) => <code>{value}</code>,
                },
                { title: "跳过原因", dataIndex: "reason" },
              ]}
              dataSource={skipped.map(({ section, key, reason }) => ({
                key: JSON.stringify([section, key]),
                name: labels.get(section) ?? section,
                recordId: key,
                reason,
              }))}
            />
          </Collapse.Panel>
        </Collapse>
      )}
    </>
  );
}

async function readFile(file: File) {
  if (!/\.json$/i.test(file.name)) throw new Error("请选择 .json 格式的文件。");
  if (!file.size) throw new Error("文件为空，请重新选择。");
  if (file.size > 1024 * 1024) throw new Error("文件超过 1 MB，请选择更小的离线数据包。");
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    JSON.parse(text);
    return text;
  } catch {
    throw new Error("无法读取文件，请检查 UTF-8 编码和 JSON 语法。");
  }
}

type Selection = { file?: File };
type Check = { preview: ImportPreview; file: string } | { problem: string };

export function ImportView({
  s,
  demo,
  close,
  run,
  refresh,
  clearFailure,
  busy,
  result,
  error,
  disabled,
  unknown,
  stopTracking,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [config, showConfig] = useState(false);
  const [selection, select] = useState<Selection | undefined>(demo ? {} : undefined);
  const [check, setCheck] = useState<Check>();
  function validate(file?: File) {
    clearFailure();
    setCheck(undefined);
    select({ file });
  }
  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function preview(selected?: File) {
      let problem = "文件校验失败，请稍后重试。";
      try {
        let file = "";
        if (selected) {
          try {
            file = await readFile(selected);
          } catch (e) {
            if (e instanceof Error) problem = e.message;
            throw e;
          }
        }
        signal.throwIfAborted();
        const response = await fetch("/api/workbench?preview", {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file, demo }),
        });
        if (!response.ok) {
          if (response.status === 400) problem = "请检查离线数据包格式和文件大小。";
          throw new Error();
        }
        const data: ImportPreview = await response.json();
        if (!signal.aborted)
          setCheck(data.error ? { problem: data.error } : { preview: data, file });
      } catch {
        if (!signal.aborted) setCheck({ problem });
      }
    }
    preview(selection.file);
    return () => controller.abort();
  }, [selection, demo]);

  if (config) return <Config close={() => showConfig(false)} />;
  const ready = check && "preview" in check ? check : undefined;
  const stale = ready && s && s.revision > ready.preview.revision;
  const problem =
    error ||
    (check && "problem" in check ? check.problem : stale ? "数据已变化，请重新校验。" : "");
  const name = demo ? "内置测试数据" : selection?.file?.name;
  const canChoose = !demo && !busy && !unknown && !result;
  return (
    <Dialog title={demo ? "加载测试数据" : "数据导入"} kind="modal importDialog" close={close}>
      <div className="drawerScroll">
        {canChoose && (
          <input
            hidden
            type="file"
            ref={input}
            accept=".json,application/json"
            aria-label="离线数据包"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) validate(file);
            }}
          />
        )}
        {name ? (
          <div className="importHeading">
            <h3>
              <IconFile aria-hidden />
              {name}
            </h3>
            {canChoose && (
              <Button variant="link" onClick={() => input.current?.click()}>
                更换文件
              </Button>
            )}
          </div>
        ) : (
          canChoose && (
            <div className="importPicker">
              <Button data-first variant="primary" onClick={() => input.current?.click()}>
                <IconUpload aria-hidden />
                选择文件
              </Button>
              <small>选择离线模拟数据包，系统将自动校验并生成预览</small>
              <small>JSON · UTF-8 · 最大 1 MB</small>
            </div>
          )
        )}
        {!demo && !result && !busy && !unknown && (
          <small>
            仅可导入模拟数据，请勿上传真实数据或凭据。启用 Live
            后，本机用户可手动将导入的回答发送给模型服务。
          </small>
        )}
        {stopTracking ? (
          <MissingReceipt stopTracking={stopTracking} />
        ) : result ? (
          <Callout role="status" tone="success">
            {result}
          </Callout>
        ) : busy ? (
          <Callout role="status" tone="info">
            正在合并数据，关闭后导入会继续。
          </Callout>
        ) : problem ? (
          <Callout role="alert" tone="error">
            {problem}
          </Callout>
        ) : selection && !check ? (
          <Callout role="status" tone="info">
            正在校验数据包和记录关联…
          </Callout>
        ) : (
          ready && (
            <Callout role="status" tone="info">
              校验通过。确认后将合并到现有数据，跳过重复或冲突的记录。
            </Callout>
          )
        )}
        {ready && <Preview key={ready.preview.digest} data={ready.preview} done={!!result} />}
      </div>
      <div className="foot">
        <div>
          {!busy && !unknown && (
            <Button variant="link" onClick={() => showConfig(true)}>
              查看当前配置
            </Button>
          )}
          {!result && !busy && !unknown && <small>确认导入前不会写入数据</small>}
        </div>
        <div className="actions">
          {result || busy ? (
            <Button variant={busy ? "default" : "primary"} onClick={close}>
              {busy ? "关闭窗口" : "完成"}
            </Button>
          ) : (
            <>
              <Button variant="default" onClick={close}>
                取消
              </Button>
              {unknown ? (
                <Button variant="primary" onClick={refresh}>
                  查询操作状态
                </Button>
              ) : problem && selection ? (
                <Button variant="primary" onClick={() => validate(selection.file)}>
                  重新校验
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={disabled || !ready || !!problem}
                  onClick={() =>
                    ready &&
                    run({
                      file: ready.file,
                      demo,
                      digest: ready.preview.digest,
                      revision: ready.preview.revision,
                    })
                  }
                >
                  确认导入
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
