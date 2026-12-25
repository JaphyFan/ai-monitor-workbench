"use client";

import Modal from "@douyinfe/semi-ui/lib/es/modal";
import { type ReactElement, type ReactNode, useLayoutEffect, useRef } from "react";

export function Dialog({
  title,
  close,
  kind,
  dismissOnBackdrop = false,
  children,
}: {
  title: string | ReactElement;
  close: () => void;
  kind: string;
  dismissOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Semi fixes the title at h5 and exposes no heading-level prop.
    content.current?.querySelector(".semi-modal-title")?.setAttribute("aria-level", "2");
    content.current?.querySelector<HTMLElement>("[data-first]")?.focus();
  }, []);

  return (
    <Modal
      visible
      centered
      motion={false}
      maskClosable={dismissOnBackdrop}
      className="board workbenchDialog"
      modalContentClass={kind}
      title={title}
      footer={null}
      onCancel={close}
      modalRender={(node) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: Only stop Escape bubbling from an expanded child control.
        <div
          ref={content}
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              event.currentTarget.querySelector('[role="combobox"][aria-expanded="true"]')
            ) {
              event.stopPropagation();
            }
          }}
        >
          {node}
        </div>
      )}
    >
      {children}
    </Modal>
  );
}
