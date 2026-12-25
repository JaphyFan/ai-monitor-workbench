import {
  IconChecklistStroked,
  IconConfigStroked,
  IconLineChartStroked,
  IconSettingStroked,
} from "@douyinfe/semi-icons";
import Button from "@douyinfe/semi-ui/lib/es/button";
import Divider from "@douyinfe/semi-ui/lib/es/divider";
import Nav from "@douyinfe/semi-ui/lib/es/navigation";
import Tooltip from "@douyinfe/semi-ui/lib/es/tooltip";
import Link from "next/link";
import { type KeyboardEvent, useState } from "react";
import { Mark } from "@/shared/ui/Brand";
import { Sidebar } from "@/shared/ui/sidebar";

type Props = {
  monitoring: boolean;
  overviewHref: string;
  tasksHref: string;
  open: (panel: "config" | "settings") => void;
};

const hintStyle = {
  className: "sidebarHint",
  position: "right",
  spacing: 16,
  showArrow: false,
  motion: false,
  trigger: "custom",
} as const;

function onPageKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
  const menu = event.currentTarget.closest('[role="menu"]');
  const links = menu?.querySelectorAll<HTMLElement>('[role="menuitem"]');
  if (!links || event.altKey || event.metaKey || event.ctrlKey) return;
  const index = Array.from(links).indexOf(event.currentTarget);
  const keys: Record<string, number> = {
    Home: 0,
    End: links.length - 1,
    ArrowUp: (index + links.length - 1) % links.length,
    ArrowDown: (index + 1) % links.length,
  };
  if (event.key === " ") {
    event.preventDefault();
    event.currentTarget.click();
  } else if (Object.hasOwn(keys, event.key)) {
    event.preventDefault();
    links[keys[event.key]].focus();
  }
}

export function WorkbenchSidebar({ monitoring, overviewHref, tasksHref, open }: Props) {
  const [hint, setHint] = useState("");
  function hintEvents(label: string) {
    return {
      onMouseEnter: () => setHint(label),
      onMouseLeave: () => setHint(""),
      onFocus: () => setHint(label),
      onBlur: () => setHint(""),
    };
  }
  const current = monitoring ? "tasks" : "overview";
  const tools = [
    { label: "监测配置", panel: "config", Icon: IconConfigStroked },
    { label: "工作台设置", panel: "settings", Icon: IconSettingStroked },
  ] as const;
  return (
    <Sidebar title={<Mark />} collapsedKey="ai-monitor-workbench.sidebar.collapsed">
      {(close, mobile, collapsed) => (
        <nav className="sideNav" aria-label="工作台">
          <Nav
            selectedKeys={[current]}
            renderWrapper={({ itemElement, props }) => {
              const label = String(props.text);
              const selected = props.itemKey === current;
              // Give the menu item one focus target and preserve Next.js client navigation.
              return (
                <li role="none">
                  <Tooltip content={label} {...hintStyle} visible={collapsed && hint === label}>
                    <Link
                      {...hintEvents(label)}
                      role="menuitem"
                      href={props.itemKey === "tasks" ? tasksHref : overviewHref}
                      className={itemElement.props.className}
                      aria-label={label}
                      aria-current={selected ? "page" : undefined}
                      data-first={mobile && selected ? true : undefined}
                      onClick={close}
                      onKeyDown={onPageKeyDown}
                    >
                      {itemElement.props.children}
                    </Link>
                  </Tooltip>
                </li>
              );
            }}
          >
            <Nav.Item
              className="sidebarPage"
              itemKey="overview"
              text="监测总览"
              icon={<IconLineChartStroked aria-hidden />}
            />
            <Nav.Item
              className="sidebarPage"
              itemKey="tasks"
              text="任务监测"
              icon={<IconChecklistStroked aria-hidden />}
            />
          </Nav>
          <Divider margin={8} />
          {tools.map(({ label, panel, Icon }) => (
            <Tooltip
              key={panel}
              content={label}
              {...hintStyle}
              visible={collapsed && hint === label}
            >
              <Button
                {...hintEvents(label)}
                theme="borderless"
                type="tertiary"
                aria-label={label}
                aria-haspopup="dialog"
                onClick={() => {
                  close();
                  open(panel);
                }}
              >
                <Icon size="large" aria-hidden />
                <span className="navText">{label}</span>
              </Button>
            </Tooltip>
          ))}
        </nav>
      )}
    </Sidebar>
  );
}
