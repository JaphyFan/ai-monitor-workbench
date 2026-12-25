"use client";
import { IconRefresh } from "@douyinfe/semi-icons";

export function AppIcon({ name }: { name: "refresh" }) {
  return (
    <IconRefresh
      aria-hidden="true"
      data-icon={name}
      style={{ fontSize: "var(--icon-size)", color: "var(--icon-color)" }}
    />
  );
}
