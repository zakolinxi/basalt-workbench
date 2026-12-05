import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Puzzle, X } from "lucide-react";
import { Button } from "../../components/ui";

// Use the platform's focus trap, Escape handling and focus restoration. A
// closed dialog is unmounted so an old editor cannot retain a focused field.
export function ExtensionDialog({
  open,
  title,
  kicker,
  onClose,
  children,
  footer,
  busy = false,
}: {
  open: boolean;
  title: ReactNode;
  kicker: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      className="xh-dialog"
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className="xh-dialog-head">
        <Puzzle size={19} />
        <div>
          <small>{kicker}</small>
          <h2 id={id}>{title}</h2>
        </div>
        <button
          type="button"
          autoFocus
          disabled={busy}
          aria-label="关闭"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </header>
      <div className="xh-dialog-body">{children}</div>
      <footer>{footer}</footer>
    </dialog>
  );
}
export function ConfirmRemoval({
  open,
  title,
  message,
  confirmLabel,
  loading,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  danger?: boolean;
}) {
  return (
    <ExtensionDialog
      open={open}
      title={title}
      kicker="扩展管理"
      busy={loading}
      onClose={onCancel}
      footer={
        <>
          <Button disabled={loading} onClick={onCancel}>
            取消
          </Button>
          <Button variant="danger" loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {message}
    </ExtensionDialog>
  );
}
