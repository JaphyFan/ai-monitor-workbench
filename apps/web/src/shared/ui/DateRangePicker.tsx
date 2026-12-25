import { IconCalendar, IconChevronDown } from "@douyinfe/semi-icons";
import BaseDatePicker from "@douyinfe/semi-ui/lib/es/datePicker/datePicker";
import MonthsGrid from "@douyinfe/semi-ui/lib/es/datePicker/monthsGrid";
import Input from "@douyinfe/semi-ui/lib/es/input";
import zh from "@douyinfe/semi-ui/lib/es/locale/source/zh_CN";
import Popover from "@douyinfe/semi-ui/lib/es/popover";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { Button } from "./Controls";
export type DateRange = { from: string; to: string };

export function dateRangeLabel({ from, to }: DateRange) {
  if (from && to) return `${from} 至 ${to}`;
  if (from) return `${from} 起`;
  if (to) return `截至 ${to}`;
  return "全部业务日";
}

function dayString(day: Date | null | undefined) {
  if (!day || Number.isNaN(day.getTime())) return "";
  return [
    String(day.getFullYear()).padStart(4, "0"),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-");
}

function localDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00`);
  return dayString(date) === value ? date : null;
}

type Props = {
  disabled?: boolean;
  scope: DateRange;
  dates: string[];
  at?: string;
  apply: (s: DateRange) => void;
};

export function DateRangePicker({ disabled, scope, dates, at, apply }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  function close() {
    setOpen(false);
    root.current?.querySelector<HTMLButtonElement>(".rangeTrigger")?.focus();
  }
  return (
    <div ref={root} className="rangePicker">
      <Popover
        trigger="custom"
        visible={open && !disabled}
        motion={false}
        showArrow={false}
        position="bottomRight"
        guardFocus={false}
        returnFocusOnClose={false}
        getPopupContainer={() => root.current ?? document.body}
        onClickOutSide={() => setOpen(false)}
        onEscKeyDown={close}
        content={
          open && (
            <RangePanel
              id={id}
              scope={scope}
              dates={dates}
              at={at}
              close={close}
              apply={(value) => {
                close();
                apply(value);
              }}
            />
          )
        }
      >
        <Button
          variant="default"
          className="select rangeTrigger"
          aria-haspopup="dialog"
          aria-controls={open ? id : undefined}
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen(!open)}
        >
          <IconCalendar aria-hidden />
          {dateRangeLabel(scope)}
          <IconChevronDown aria-hidden />
        </Button>
      </Popover>
    </div>
  );
}

function RangePanel({
  scope,
  dates,
  at,
  apply,
  close,
  id,
}: Props & { close: () => void; id: string }) {
  const initPanel = useCallback((node: HTMLFormElement | null) => {
    node?.closest('[role="dialog"]')?.setAttribute("aria-label", "业务日期范围");
    node?.querySelector("input")?.focus();
  }, []);
  const [draft, setDraft] = useState({ from: scope.from, to: scope.to });
  const [active, setActive] = useState<"rangeStart" | "rangeEnd">("rangeStart");
  const { from, to } = draft;
  const anchor = at?.slice(0, 10) ?? "";
  const invalid = (from && !localDay(from)) || (to && !localDay(to));
  const error = invalid
    ? "请按 YYYY-MM-DD 输入日期"
    : from && to && from > to
      ? "结束日期不能早于开始日期"
      : "";
  const selected = useMemo(
    () => (error || (!from && !to) ? [] : [localDay(from), localDay(to)]),
    [from, to, error],
  );
  function recent(days: number) {
    const first = localDay(anchor);
    if (!first) return;
    first.setDate(first.getDate() - days + 1);
    setDraft({ from: dayString(first), to: anchor });
    setActive("rangeStart");
  }

  return (
    <form
      className="rangePanel"
      id={id}
      ref={initPanel}
      onSubmit={(e) => {
        e.preventDefault();
        if (!error) apply(draft);
      }}
    >
      <div className="rangeShortcuts">
        <Button
          variant="textOnly"
          onClick={() => {
            setDraft({ from: "", to: "" });
            setActive("rangeStart");
          }}
        >
          全部日期
        </Button>
        {[7, 14, 30].map((days) => (
          <Button
            key={days}
            variant="textOnly"
            disabled={!localDay(anchor)}
            onClick={() => recent(days)}
          >
            近{days}天
          </Button>
        ))}
      </div>
      <div className="rangeFields">
        {(["from", "to"] as const).map((key) => {
          const label = key === "from" ? "开始日期" : "结束日期";
          const side = key === "from" ? "rangeStart" : "rangeEnd";
          return (
            <Input
              key={key}
              aria-label={label}
              placeholder={label}
              aria-describedby={`${id}-hint`}
              className={active === side ? "rangeActive" : ""}
              value={draft[key]}
              showClear
              onFocus={() => setActive(side)}
              onClick={() => setActive(side)}
              onChange={(value) => {
                setDraft({ ...draft, [key]: value });
                setActive(side);
              }}
            />
          );
        })}
      </div>
      {/* DatePicker's built-in confirmation rejects open intervals. Use its grid for partial selections. */}
      <div className={`${BaseDatePicker.defaultProps.prefixCls} rangeCalendar`}>
        <MonthsGrid
          type="dateRange"
          locale={zh.DatePicker}
          localeCode={zh.code}
          dateFnsLocale={zh.dateFnsLocale}
          format="yyyy-MM-dd"
          insetInput={false}
          density="default"
          onPanelChange={BaseDatePicker.defaultProps.onPanelChange}
          weekStartsOn={1}
          defaultPickerValue={localDay(dates[0] || anchor) ?? undefined}
          defaultValue={selected}
          rangeInputFocus={active}
          setRangeInputFocus={setActive}
          isAnotherPanelHasOpened={() => false}
          onChange={(values) => {
            const key = active === "rangeStart" ? "from" : "to";
            setDraft({ ...draft, [key]: dayString(values[key === "from" ? 0 : 1]) });
          }}
        />
      </div>
      <p className="rangeHint" id={`${id}-hint`}>
        {error ? (
          <span className="invalidText" role="alert">
            {error}
          </span>
        ) : (
          "包含起止两天，留空的一端不限日期。"
        )}
      </p>
      <div className="rangeActions">
        <Button variant="link" onClick={() => apply({ from: "", to: "" })}>
          清空日期
        </Button>
        <Button variant="default" onClick={close}>
          取消
        </Button>
        <Button variant="primary" type="submit" disabled={!!error}>
          应用范围
        </Button>
      </div>
    </form>
  );
}
