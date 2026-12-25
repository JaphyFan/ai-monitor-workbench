import { IconCalendar, IconChevronDown } from "@douyinfe/semi-icons";
import DatePicker, { type BaseDatePicker } from "@douyinfe/semi-ui/lib/es/datePicker";
import { useId, useRef, useState } from "react";
import { Button } from "./Controls";
import { Dialog } from "./Dialog";
export type DateRange = { from: string; to: string };

export function DateRangePicker({
  disabled,
  scope,
  dates,
  apply,
}: {
  disabled?: boolean;
  scope: DateRange;
  dates: string[];
  apply: (s: DateRange) => void;
}) {
  const id = useId();
  const start = useRef<BaseDatePicker>(null);
  const end = useRef<BaseDatePicker>(null);
  const [draft, set] = useState<DateRange | null>(null);
  const [invalid, setInvalid] = useState({ from: false, to: false });
  const min = dates[0],
    max = dates.at(-1) ?? min;
  // Compare calendar days in the picker's local coordinates, never UTC instants.
  const first = min ? new Date(`${min}T00:00:00`) : undefined;
  const last = max ? new Date(`${max}T23:59:59.999`) : undefined;
  const bad = invalid.from || invalid.to || (draft && (draft.from || min) > (draft.to || max));
  const label =
    scope.from || scope.to
      ? `${scope.from || min || "不限"} 至 ${scope.to || max || "不限"}`
      : "全部业务日";
  return (
    <>
      <Button
        variant="default"
        className="select rangeTrigger"
        aria-haspopup="dialog"
        aria-expanded={!!draft}
        disabled={disabled}
        onClick={() => {
          setInvalid({ from: false, to: false });
          set({ from: scope.from, to: scope.to });
        }}
      >
        <IconCalendar aria-hidden />
        {label}
        <IconChevronDown aria-hidden />
      </Button>
      {draft && (
        <Dialog title="业务日期范围" kind="modal settings" close={() => set(null)}>
          <form
            onKeyDownCapture={(event) => {
              if (
                event.key === "Escape" &&
                event.currentTarget.querySelector('[aria-expanded="true"]')
              ) {
                event.stopPropagation();
                start.current?.close();
                end.current?.close();
              }
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!bad) {
                apply(draft);
                set(null);
              }
            }}
          >
            <div className="rangeFields">
              {(["from", "to"] as const).map((k) => (
                // biome-ignore lint/a11y/noLabelWithoutControl: Semi DatePicker renders one nested input without forwarding id.
                <label
                  key={k}
                  onChangeCapture={(event) => {
                    // Semi only emits onChange for accepted dates. Block stale values while typing.
                    if (event.target instanceof HTMLInputElement) {
                      setInvalid({ ...invalid, [k]: event.target.value !== draft[k] });
                    }
                  }}
                >
                  <span>{k === "from" ? "开始日期" : "结束日期"}</span>
                  <DatePicker
                    ref={k === "from" ? start : end}
                    type="date"
                    format="yyyy-MM-dd"
                    style={{ width: "100%" }}
                    autoFocus={k === "from"}
                    validateStatus={bad ? "error" : "default"}
                    aria-describedby={id}
                    defaultPickerValue={k === "from" ? min : max}
                    disabledDate={(date) =>
                      !date || !!(first && date < first) || !!(last && date > last)
                    }
                    value={draft[k]}
                    onChange={(_, value) => {
                      setInvalid({ ...invalid, [k]: false });
                      set({ ...draft, [k]: typeof value === "string" ? value : "" });
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="rangeHint" id={id}>
              {bad ? (
                <span role="alert" className="invalidText">
                  {invalid.from || invalid.to
                    ? min && max
                      ? `请按 YYYY-MM-DD 输入 ${min} 至 ${max} 之间的日期`
                      : "请按 YYYY-MM-DD 输入日期"
                    : "结束日期不能早于开始日期"}
                </span>
              ) : (
                "包含起止两天，未选择的日期使用数据范围边界。"
              )}
            </p>
            <div className="foot">
              <Button
                variant="textOnly"
                onClick={() => {
                  apply({ from: "", to: "" });
                  set(null);
                }}
              >
                清空日期
              </Button>
              <Button type="submit" variant="primary" disabled={!!bad}>
                应用范围
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
