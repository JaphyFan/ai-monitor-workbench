import { isValidElement, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

export function GridHeader({
  columns,
  className,
}: {
  columns: readonly ReactNode[];
  className: string;
}) {
  return (
    <div className={cn(className, "colhead")}>
      {columns.map((column, index) => (
        <span
          key={
            typeof column === "string"
              ? column
              : isValidElement(column) && column.key
                ? column.key
                : index
          }
        >
          {column}
        </span>
      ))}
    </div>
  );
}
