import type { ReactNode, RefObject } from "react";
import { useId, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useModalDismiss } from "./use-modal-dismiss";

type Props = {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  restoreFocusFallback?: RefObject<HTMLElement | null>;
};

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  restoreFocusFallback,
}: Props) {
  const titleId = useId();
  const descriptionId = useId();
  const opener = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useModalDismiss(open && !restoreFocusFallback, onClose);

  if (!open) return null;
  const content = (
    <>
      <div className="modal-head">
        <div>
          {restoreFocusFallback ? <Dialog.Title>{title}</Dialog.Title> : <h2 id={titleId}>{title}</h2>}
          {description && (restoreFocusFallback
            ? <Dialog.Description className="muted">{description}</Dialog.Description>
            : <p id={descriptionId} className="muted">{description}</p>)}
        </div>
        <button ref={closeButton} type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </>
  );

  if (restoreFocusFallback) {
    return (
      <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-backdrop">
            <Dialog.Content
              className="modal"
              aria-modal="true"
              {...(!description && { "aria-describedby": undefined })}
              onOpenAutoFocus={(event) => {
                const active = document.activeElement;
                opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
                event.preventDefault();
                closeButton.current?.focus({ preventScroll: true });
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                const target = opener.current?.isConnected ? opener.current : restoreFocusFallback.current;
                target?.focus({ preventScroll: true });
              }}
            >
              {content}
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.currentTarget === e.target) onClose();
      }}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        {content}
      </section>
    </div>
  );
}
