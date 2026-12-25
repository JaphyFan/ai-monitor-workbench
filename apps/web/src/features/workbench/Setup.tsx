import { IconChevronDown, IconChevronRight, IconLayers, IconTick } from "@douyinfe/semi-icons";
import Collapse from "@douyinfe/semi-ui/lib/es/collapse";
import Popover from "@douyinfe/semi-ui/lib/es/popover";
import RadioGroup from "@douyinfe/semi-ui/lib/es/radio/radioGroup";
import Spin from "@douyinfe/semi-ui/lib/es/spin";
import Table from "@douyinfe/semi-ui/lib/es/table";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { StatusPanel } from "@/features/status/StatusPanel";
import { Badge, Button, SearchInput, Select } from "@/shared/ui/Controls";
import { Dialog } from "@/shared/ui/Dialog";
import { Callout, EmptyState } from "@/shared/ui/Feedback";
import { MissingReceipt, Platform } from "./Common";
import { assetName, getData, type Snapshot, type Submit } from "./model";

type ConfigData = Pick<Snapshot, "assets" | "sources">;
type PickerProps = { s: Snapshot; selected: string; choose: (asset: string) => void };

export function Picker({ s, selected, choose }: PickerProps) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const name = assetName(s, selected) || "全部监测对象";

  useEffect(() => {
    if (!expanded) return;
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    }
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      setExpanded(false);
      root.current?.querySelector<HTMLButtonElement>(".scopeControl")?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside, true);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside, true);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [expanded]);

  return (
    <div className="scopePicker" ref={root}>
      <Popover
        trigger="custom"
        guardFocus={false}
        returnFocusOnClose={false}
        visible={expanded}
        motion={false}
        position="bottomLeft"
        showArrow={false}
        getPopupContainer={() => root.current ?? document.body}
        content={
          <section
            id={id}
            className="picker"
            aria-label="选择监测对象"
            ref={(node) => {
              // Semi Popover owns the nonmodal dialog but does not forward its accessible name.
              node?.closest('[role="dialog"]')?.setAttribute("aria-label", "选择监测对象");
            }}
          >
            <PickerOptions
              s={s}
              selected={selected}
              choose={(asset) => {
                setExpanded(false);
                root.current?.querySelector<HTMLButtonElement>(".scopeControl")?.focus();
                choose(asset);
              }}
            />
          </section>
        }
      >
        <Button
          variant="default"
          className="select scopeControl"
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          aria-label={`选择监测对象，${name}`}
          title={selected ? `${name} · ${selected}` : name}
          onClick={() => setExpanded(!expanded)}
        >
          <IconLayers aria-hidden />
          <span className="scopeName">{name}</span>
          <IconChevronDown aria-hidden />
        </Button>
      </Popover>
    </div>
  );
}

function PickerOptions({ s, selected, choose }: PickerProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const [q, setQ] = useState("");
  const [needle, search] = useState("");
  const [composing, compose] = useState(false);
  const rows = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (composing) return;
    const timer = setTimeout(() => search(q.trim().toLowerCase()), 250);
    return () => clearTimeout(timer);
  }, [q, composing]);
  function move(event: KeyboardEvent<HTMLInputElement | HTMLButtonElement>) {
    const root = rows.current;
    if (!root || event.nativeEvent.isComposing) return;
    const { currentTarget: el, key } = event;
    const items = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-pick]"));
    const index = el instanceof HTMLButtonElement ? items.indexOf(el) : -1;
    if (key === "ArrowUp" || key === "ArrowDown") {
      event.preventDefault();
      const next = key === "ArrowUp" ? index - 1 : index + 1;
      if (next < 0) input.current?.focus();
      else items[next]?.focus();
    } else if (index >= 0 && (key === "ArrowLeft" || key === "ArrowRight")) {
      const group = el.closest(".pickRows > section");
      const expand = group?.querySelector<HTMLButtonElement>("[aria-expanded]");
      if (!expand) return;
      event.preventDefault();
      const parent = group?.querySelector<HTMLButtonElement>("[data-pick]");
      if (el !== parent) {
        if (key === "ArrowLeft") parent?.focus();
      } else if (expand.getAttribute("aria-expanded") === "true") {
        if (key === "ArrowLeft") expand.click();
        else group?.querySelector<HTMLButtonElement>(".childRow")?.focus();
      } else if (key === "ArrowRight") expand.click();
    }
  }
  const [open, toggle] = useState<string[]>([
    s.assets.find((a) => a.asset_id === selected)?.brand_id ?? s.assets[0]?.brand_id,
  ]);
  const active = s.assets.filter((a) => a.active);
  const groups = active
    .filter((a) => a.asset_id === a.brand_id)
    .map((a) => {
      const match = (a.asset_name + a.asset_id).toLowerCase().includes(needle);
      const children = active.filter(
        (c) =>
          c.brand_id === a.asset_id &&
          c.asset_id !== a.asset_id &&
          (match || (c.asset_name + c.asset_id).toLowerCase().includes(needle)),
      );
      return { a, children, match };
    })
    .filter((g) => g.match || g.children.length);
  return (
    <>
      <SearchInput
        ref={input}
        aria-label="搜索监测对象"
        placeholder="搜索品牌、产品或编号"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onCompositionStart={() => compose(true)}
        onCompositionEnd={() => compose(false)}
        onKeyDown={move}
      />
      <div className="pickRows" ref={rows}>
        {!needle && (
          <Button
            variant="bare"
            data-pick
            onKeyDown={move}
            aria-pressed={!selected}
            className={!selected ? "selectedRow" : ""}
            onClick={() => choose("")}
          >
            <IconLayers aria-hidden />
            全部监测对象{!selected && <IconTick aria-hidden />}
          </Button>
        )}
        {groups.map(({ a, children }) => {
          const id = a.asset_id,
            expanded = !!needle || open.includes(id);
          return (
            <section key={id}>
              <div className={`groupRow ${selected === id ? "selectedRow" : ""}`}>
                <Button
                  variant="iconButton"
                  aria-label={`${expanded ? "收起" : "展开"}${a.asset_name}`}
                  aria-expanded={expanded}
                  disabled={!!needle || !children.length}
                  onClick={() => toggle(expanded ? open.filter((v) => v !== id) : [...open, id])}
                >
                  {expanded ? <IconChevronDown aria-hidden /> : <IconChevronRight aria-hidden />}
                </Button>
                <Button
                  variant="bare"
                  data-pick
                  aria-pressed={selected === id}
                  onKeyDown={move}
                  onClick={() => choose(id)}
                >
                  <b>{a.asset_name}</b>
                  <small>{id}</small>
                  <small>{children.length} 个产品</small>
                </Button>
              </div>
              {expanded &&
                children.map((c) => (
                  <Button
                    variant="bare"
                    key={c.asset_id}
                    data-pick
                    onKeyDown={move}
                    aria-pressed={selected === c.asset_id}
                    className={`childRow ${selected === c.asset_id ? "selectedRow" : ""}`}
                    onClick={() => choose(c.asset_id)}
                  >
                    {c.asset_name}
                    <small>{c.asset_id}</small>
                  </Button>
                ))}
            </section>
          );
        })}
        {!groups.length && (
          <p className="soft" role="status">
            {needle ? (
              <>
                没有找到匹配的监测对象{" "}
                <Button
                  variant="link"
                  onClick={() => {
                    setQ("");
                    input.current?.focus();
                  }}
                >
                  清空搜索
                </Button>
              </>
            ) : (
              "还没有可用的监测对象"
            )}
          </p>
        )}
      </div>
    </>
  );
}
export function Config({ close }: { close: () => void }) {
  const [data, setData] = useState<ConfigData | "loading" | "failed">("loading");
  useEffect(() => {
    if (data !== "loading") return;
    const controller = new AbortController();
    const { signal } = controller;
    // The configuration covers every source and asset, independent of page filters.
    getData<ConfigData>({}, signal)
      .then(({ assets, sources }) => {
        if (!signal.aborted) setData({ assets, sources });
      })
      .catch(() => {
        if (!signal.aborted) setData("failed");
      });
    return () => controller.abort();
  }, [data]);

  const [objects, show] = useState(false);
  return (
    <Dialog title="监测配置" kind="modal config" close={close}>
      {typeof data === "string" ? (
        <div className="drawerScroll">
          {data === "failed" ? (
            <Callout role="alert" tone="error">
              无法读取监测配置，请检查本地业务服务。
              <Button variant="link" onClick={() => setData("loading")}>
                重试
              </Button>
            </Callout>
          ) : (
            <div role="status">
              <Spin size="small" /> 正在读取监测配置…
            </div>
          )}
        </div>
      ) : (
        <ConfigTable s={data} objects={objects} show={show} close={close} />
      )}
    </Dialog>
  );
}

type Asset = Snapshot["assets"][number];

function AssetLine({ asset, count }: { asset: Asset; count?: string }) {
  return (
    <span className="assetLine">
      <span className="assetLabel">
        <span>{asset.asset_name}</span>
        <code>{asset.asset_id}</code>
      </span>
      {count && <span className="productCount">{count}</span>}
      <Badge className={asset.active ? "green" : ""}>{asset.active ? "已启用" : "已停用"}</Badge>
    </span>
  );
}

function BrandGroups({ assets, query }: { assets: Asset[]; query: string }) {
  const matches = (a: Asset) =>
    [a.asset_name, a.asset_id].some((value) => value.toLowerCase().includes(query));
  const products = new Map<string, Asset[]>();
  for (const asset of assets) {
    if (asset.asset_id === asset.brand_id) continue;
    const siblings = products.get(asset.brand_id) ?? [];
    siblings.push(asset);
    products.set(asset.brand_id, siblings);
  }
  const groups = assets
    .filter((a) => a.asset_id === a.brand_id)
    .flatMap((brand) => {
      const all = products.get(brand.asset_id) ?? [];
      const hit = matches(brand);
      const items = hit ? all : all.filter(matches);
      return hit || items.length ? [{ brand, items, total: all.length }] : [];
    });
  if (!groups.length) return <EmptyState>没有匹配的监测对象</EmptyState>;
  return (
    <Collapse
      key={query}
      className="brandGroups"
      expandIconPosition="left"
      motion={false}
      defaultActiveKey={groups.filter((g) => g.total).map((g) => g.brand.asset_id)}
    >
      {groups.map(({ brand, items, total }) => (
        <Collapse.Panel
          key={brand.asset_id}
          itemKey={brand.asset_id}
          showArrow={!!total}
          disabled={!total}
          header={
            <AssetLine
              asset={brand}
              count={
                items.length === total
                  ? `${total} 个产品`
                  : `匹配 ${items.length} / ${total} 个产品`
              }
            />
          }
        >
          <ul aria-label={`${brand.asset_name}旗下产品`}>
            {items.map((product) => (
              <li key={product.asset_id}>
                <AssetLine asset={product} />
              </li>
            ))}
          </ul>
        </Collapse.Panel>
      ))}
    </Collapse>
  );
}

function ConfigTable({
  s,
  objects,
  show,
  close,
}: {
  s: ConfigData;
  objects: boolean;
  show: (value: boolean) => void;
  close: () => void;
}) {
  const groupName = useId();
  const [query, set] = useState("");
  return (
    <>
      <div className="configHead">
        <RadioGroup
          type="button"
          aria-label="监测配置分类"
          name={groupName}
          value={objects ? "objects" : "sources"}
          onChange={(e) => show(e.target.value === "objects")}
          options={[
            { label: `采集数据源 ${s.sources.length}`, value: "sources" },
            { label: `监测对象 ${s.assets.length}`, value: "objects" },
          ]}
        />
        {objects ? (
          <SearchInput
            aria-label="搜索对象、编号或品牌"
            placeholder="搜索对象、编号或品牌"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
        ) : (
          <Badge>只读</Badge>
        )}
      </div>
      <div className="configList">
        {objects ? (
          <BrandGroups assets={s.assets} query={query.trim().toLowerCase()} />
        ) : (
          <Table
            pagination={false}
            columns={[
              { title: "数据源", dataIndex: "source", width: "27%" },
              { title: "回放方式与地址", dataIndex: "endpoint" },
              { title: "调用限额", dataIndex: "limit", width: "23%" },
              { title: "状态", dataIndex: "status", width: "16%" },
            ]}
            dataSource={s.sources.map((c) => ({
              key: c.connector_id,
              source: (
                <>
                  <Platform name={c.platform} />
                  <small>{c.connector_id}</small>
                </>
              ),
              endpoint: (
                <>
                  离线回放<small>{c.endpoint}</small>
                </>
              ),
              limit: `${c.rate_limit_per_minute} 次 / 分钟`,
              status: (
                <Badge className={c.enabled ? "green" : ""}>
                  {c.enabled ? "已启用" : "已停用"}
                </Badge>
              ),
            }))}
          />
        )}
      </div>
      <div className="foot">
        <small>
          {objects
            ? "按品牌分组，点击品牌可展开或收起旗下产品。"
            : "展示全部监测配置，不受筛选影响。限额仅供参考。"}
        </small>
        <Button variant="default" onClick={close}>
          关闭
        </Button>
      </div>
    </>
  );
}
type SettingsProps = {
  lookup?: () => void;
  stopTracking?: () => void;
  loadDemo: () => void;
  loadFile: () => void;
  importing: boolean;
  blocked: boolean;
};

// LocalDateTime.toString() and JSON can omit different trailing zeros for the same instant.
function momentLabel(value: string) {
  const [clock, fraction = ""] = value.replace("T", " ").split(".");
  const digits = fraction.replace(/0+$/, "");
  return digits ? `${clock}.${digits}` : clock.replace(/( \d\d:\d\d):00$/, "$1");
}

export function Settings({
  lookup,
  stopTracking,
  s,
  close,
  submit,
  blocked,
  loadDemo,
  loadFile,
  importing,
}: SettingsProps & { s?: Snapshot; close: () => void; submit: Submit }) {
  const current = s?.moments.find((t) => momentLabel(t) === momentLabel(s.at)) ?? s?.at ?? "";
  const [time, select] = useState(current);
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");
  const pending = status === "saving";
  async function save() {
    setStatus("saving");
    if (await submit("time", { at: time })) close();
    else setStatus("failed");
  }
  return (
    <Dialog title="工作台设置" kind="modal settings" close={close}>
      {stopTracking && <MissingReceipt stopTracking={stopTracking} />}
      {lookup ? (
        <Button variant="link" onClick={lookup}>
          查询操作状态
        </Button>
      ) : (
        status === "failed" && (
          <Callout role="alert" tone="error">
            未能完成操作，请刷新并核对任务状态。
          </Callout>
        )
      )}
      <div className="prefs drawerScroll">
        <div className="switchLine importHeading">
          <div>本地文件</div>
          <Button
            variant="default"
            disabled={!s || pending || (blocked && !importing)}
            onClick={loadFile}
          >
            数据导入
          </Button>
        </div>
        <div className="switchLine importHeading">
          <div>
            内置离线样本<small>导入前可预览合并结果</small>
          </div>
          <Button variant="default" disabled={!s || blocked || pending} onClick={loadDemo}>
            加载测试数据
          </Button>
        </div>
        <StatusPanel />
        {s && s.moments.length > 0 && (
          <Collapse motion={false} lazyRender expandIconPosition="left">
            <Collapse.Panel itemKey="demo" header="演示工具">
              <div className="demoTime">
                <strong>业务观察时点</strong>
                <small>
                  回看保留后续记录，已有后续处理的任务只读。向前切换会调度全部监测对象和平台。
                </small>
                <small>T+1 04:00 开始排队（Mock），12:00 首次巡检</small>
                <small>T+2 09:00 交付前巡检</small>
                <Select
                  aria-label="业务观察时点"
                  disabled={s.busy || blocked || pending}
                  value={time}
                  onChange={select}
                >
                  {s.moments.map((t) => (
                    <Select.Option key={t} value={t}>
                      {momentLabel(t)}
                    </Select.Option>
                  ))}
                </Select>
                <Button
                  variant="primary"
                  disabled={s.busy || blocked || pending || time === current}
                  onClick={save}
                >
                  {pending
                    ? "切换中…"
                    : time === current
                      ? "切换时点"
                      : momentLabel(time) < momentLabel(current)
                        ? "回看此时点"
                        : "推进演示"}
                </Button>
              </div>
            </Collapse.Panel>
          </Collapse>
        )}
      </div>
      <div className="foot">
        <Button variant="default" disabled={pending} onClick={close}>
          完成
        </Button>
      </div>
    </Dialog>
  );
}
