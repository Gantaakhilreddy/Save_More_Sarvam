import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { useState, type ComponentProps, type ReactElement } from "react";
import { Button } from "@/components/life/ui";

export function ConfirmAction({
  trigger, title, description, onConfirm, confirmLabel = "Delete",
}: {
  trigger: ReactElement;
  title: string;
  description: string;
  onConfirm: () => Promise<boolean | void>;
  confirmLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    try {
      const result = await onConfirm();
      if (result !== false) setOpen(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="dialog-overlay fixed inset-0 z-[60] bg-ink/35" />
        <AlertDialog.Content className="dialog-content modal-content confirm-content rounded-3xl bg-card p-6 shadow-card-hover">
          <AlertDialog.Title className="font-display text-2xl">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm leading-relaxed text-muted">{description}</AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <AlertDialog.Cancel asChild><Button intent="quiet" disabled={busy}>Cancel</Button></AlertDialog.Cancel>
            <Button intent="danger" disabled={busy} onClick={() => void confirm()}>{busy ? "Working…" : confirmLabel}</Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function ConfirmButton({
  confirmTitle = "Delete item?",
  description = "This action cannot be undone.",
  onConfirm,
  ...button
}: Omit<ComponentProps<typeof Button>, "onClick"> & {
  confirmTitle?: string;
  description?: string;
  onConfirm: () => Promise<boolean | void>;
}) {
  return (
    <ConfirmAction
      title={confirmTitle}
      description={description}
      onConfirm={onConfirm}
      trigger={<Button {...button} />}
    />
  );
}
