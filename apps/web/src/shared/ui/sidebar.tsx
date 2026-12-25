"use client";

import { IconMenu, IconSidebar } from "@douyinfe/semi-icons";
import Layout from "@douyinfe/semi-ui/lib/es/layout";
import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "./Controls";
import { Dialog } from "./Dialog";
import "./sidebar.css";

// Run while parsing the server HTML, before the first paint. Only the marker is
// transient. React takes over the same layout when the preference has been read.
const restoreLayout = `try {
  const marker = document.currentScript;
  if (localStorage.getItem(marker.dataset.key) === "true") marker.dataset.folded = "";
} catch {}`;

const mobileQuery = "(max-width: 860px)";

type Props = {
  title: ReactElement;
  collapsedKey: string;
  children: (close: () => void, mobile: boolean, collapsed: boolean) => ReactNode;
};

export function Sidebar({ title, collapsedKey, children }: Props) {
  const [mobile, setMobile] = useState(false);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean | null>(null);
  const [animate, setAnimate] = useState(false);
  const desktop = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    try {
      setCollapsed(localStorage.getItem(collapsedKey) === "true");
    } catch {
      setCollapsed(false);
    }
    const query = window.matchMedia?.(mobileQuery);
    if (!query) return;
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [collapsedKey]);

  useLayoutEffect(() => {
    if (!mobile && open) {
      setOpen(false);
      desktop.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    }
  }, [mobile, open]);

  function toggle() {
    // CSS can switch layouts before the media query change event reaches React.
    const narrow = window.matchMedia?.(mobileQuery).matches ?? mobile;
    if (narrow !== mobile) setMobile(narrow);
    if (narrow) return setOpen((visible) => !visible);
    setAnimate(true);
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(collapsedKey, String(!collapsed));
    } catch {
      // Toggling still works for this session.
    }
  }

  const onShortcut = useEffectEvent(toggle);
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.key === "b" &&
        (event.metaKey || event.ctrlKey) &&
        !event.defaultPrevented &&
        !event.repeat &&
        !event.altKey &&
        !document.querySelector('[role="dialog"]:not(.sidebarMenu)') &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.matches("input, textarea, select"))
        )
      ) {
        event.preventDefault();
        onShortcut();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const close = () => {
    if (mobile) document.querySelector<HTMLElement>(".menuTrigger")?.focus();
    setOpen(false);
  };
  const label = collapsed ? "展开侧边栏" : "收起侧边栏";
  return (
    <>
      <Button
        variant="iconButton"
        className="menuTrigger"
        aria-label="打开侧边栏"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        <IconMenu size="large" aria-hidden />
      </Button>
      {mobile ? (
        open && (
          <Dialog title={title} kind="sidebarMenu" close={close} dismissOnBackdrop>
            {children(close, true, false)}
          </Dialog>
        )
      ) : (
        <Layout.Sider
          role="complementary"
          aria-label="工作台侧栏"
          className="sidebar"
          data-animate={animate}
          data-state={collapsed ? "collapsed" : "expanded"}
          data-collapsible={collapsed ? "icon" : ""}
        >
          {collapsed === null && (
            <script data-key={collapsedKey} suppressHydrationWarning>
              {restoreLayout}
            </script>
          )}
          <div ref={desktop} className="sidebarBody">
            <div className="sidebarHead">
              {title}
              <Button
                variant="iconButton"
                title={`${label} (⌘B / Ctrl+B)`}
                aria-label={label}
                aria-keyshortcuts="Meta+B Control+B"
                aria-expanded={!collapsed}
                onClick={toggle}
              >
                <IconSidebar aria-hidden />
              </Button>
            </div>
            {children(close, false, !!collapsed)}
          </div>
        </Layout.Sider>
      )}
    </>
  );
}
