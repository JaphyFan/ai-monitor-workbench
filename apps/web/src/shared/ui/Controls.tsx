"use client";

import { IconChevronDown, IconSearch } from "@douyinfe/semi-icons";
import SemiButton from "@douyinfe/semi-ui/lib/es/button";
import Input from "@douyinfe/semi-ui/lib/es/input";
import SemiSelect from "@douyinfe/semi-ui/lib/es/select";
import Tag from "@douyinfe/semi-ui/lib/es/tag";
import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "@/shared/lib/utils";

const variants = {
  default: "btn",
  primary: "btn primary",
  textOnly: "btn textOnly",
  bare: "btn bare",
  danger: "btn danger",
  iconButton: "iconButton",
  link: "link",
};
type Style = { variant?: keyof typeof variants };

export function Button({
  variant,
  className,
  type = "button",
  ...props
}: Omit<ComponentProps<"button">, "ref"> & Style) {
  // Composite rows and chart hit targets need their own grid children.
  if (!variant) return <button type={type} className={className} {...props} />;

  const solid = variant === "primary" || variant === "danger";
  return (
    <SemiButton
      {...props}
      htmlType={type}
      type={
        variant === "danger"
          ? "danger"
          : ["iconButton", "bare", "default"].includes(variant)
            ? "tertiary"
            : "primary"
      }
      theme={solid ? "solid" : variant === "default" ? "light" : "borderless"}
      className={cn(variants[variant], className)}
    />
  );
}

export function ActionLink({ variant = "link", className, ...props }: ComponentProps<"a"> & Style) {
  return <a className={cn(variants[variant], className)} {...props} />;
}

export function SearchInput({
  ref,
  onChange,
  ...props
}: Pick<
  ComponentProps<"input">,
  | "id"
  | "aria-label"
  | "placeholder"
  | "onChange"
  | "ref"
  | "onKeyDown"
  | "onCompositionStart"
  | "onCompositionEnd"
> & { value?: string }) {
  const generatedId = useId();
  const id = props.id ?? generatedId;
  return (
    <label className="search" htmlFor={id}>
      <Input
        {...props}
        ref={ref}
        id={id}
        type="search"
        prefix={<IconSearch aria-hidden="true" />}
        onChange={(_, event) => onChange?.(event)}
      />
    </label>
  );
}

export function Select({
  "aria-label": label,
  onChange,
  ...props
}: {
  "aria-label": string;
  id?: string;
  placeholder?: string;
  value: string;
  disabled?: boolean;
  children: ReactNode;
  onChange: (value: string) => void;
}) {
  const labelId = useId();
  return (
    <>
      <span hidden id={labelId}>
        {label}
      </span>
      <SemiSelect
        motion={false}
        defaultActiveFirstOption={false}
        arrowIcon={<IconChevronDown aria-hidden />}
        {...props}
        aria-labelledby={labelId}
        className="select"
        onChange={(value) => {
          if (typeof value === "string") onChange(value);
        }}
      />
    </>
  );
}
Select.Option = SemiSelect.Option;
Select.OptGroup = SemiSelect.OptGroup;

export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return <Tag className={cn("tag", className)}>{children}</Tag>;
}
