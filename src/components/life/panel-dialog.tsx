import * as Dialog from "@radix-ui/react-dialog";
import { useRef, type ReactNode } from "react";

export function PanelDialog({
  open, onClose, title, placement, children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  placement: "search" | "notifications" | "sheet";
  children: ReactNode;
}) {
  const previousFocus = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-ink/30" />
        <Dialog.Content
          className={`dialog-content panel-dialog panel-dialog-${placement}`}
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (previousFocus.current?.isConnected) previousFocus.current.focus();
          }}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
