import { DateRangePicker } from "@/shared/ui/DateRangePicker";
import type { Scope } from "./model";

export function Range({
  scope,
  apply,
  ...props
}: {
  disabled?: boolean;
  scope: Scope;
  dates: string[];
  apply: (scope: Scope) => void;
}) {
  return (
    <DateRangePicker {...props} scope={scope} apply={(range) => apply({ ...scope, ...range })} />
  );
}
