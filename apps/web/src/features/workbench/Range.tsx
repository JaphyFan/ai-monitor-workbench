import { DateRangePicker } from "@/shared/ui/DateRangePicker";
import type { Scope } from "./model";

export function Range({
  scope,
  apply,
  ...props
}: {
  scope: Scope;
  dates: string[];
  at?: string;
  apply: (scope: Scope) => void;
}) {
  return (
    <DateRangePicker {...props} scope={scope} apply={(range) => apply({ ...scope, ...range })} />
  );
}
