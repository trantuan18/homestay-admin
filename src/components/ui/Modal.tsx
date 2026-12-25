import type { CSSProperties, ReactNode, RefObject } from "react";
import { useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";

type ModalFrameProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className: string;
  style?: CSSProperties;
  overlayStyle?: CSSProperties;
  hasDescription?: boolean;
  restoreFocusFallback?: RefObject<HTMLElement | null>;
};

export function ModalFrame({
  open,
  onClose,
  children,
  className,
  style,
  overlayStyle,
  hasDescription,
  restoreFocusFallback,
}: ModalFrameProps) {
  const opener = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement>(null);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop" style={overlayStyle}>
          <Dialog.Content
            ref={content}
            className={className}
            style={style}
            aria-modal="true"
            {...(!hasDescription && { "aria-describedby": undefined })}
            onOpenAutoFocus={(event) => {
              const active = document.activeElement;
              opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
              const initialFocus = content.current?.querySelector<HTMLElement>("[data-initial-focus]");
              if (initialFocus) {
                initialFocus.focus({ preventScroll: true });
                if (document.activeElement === initialFocus) event.preventDefault();
              }
            }}
            onCloseAutoFocus={(event) => {
              const target = opener.current?.isConnected ? opener.current : restoreFocusFallback?.current;
              if (target) {
                event.preventDefault();
                target.focus({ preventScroll: true });
              }
            }}
          >
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type Props = Pick<ModalFrameProps, "open" | "onClose" | "children" | "restoreFocusFallback"> & {
  title: string;
  description?: string;
  footer?: ReactNode;
};

export function Modal({ open, title, description, onClose, children, footer, restoreFocusFallback }: Props) {
  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      className="modal"
      hasDescription={Boolean(description)}
      restoreFocusFallback={restoreFocusFallback}
    >
      <div className="modal-head">
        <div>
          <Dialog.Title>{title}</Dialog.Title>
          {description && <Dialog.Description className="muted">{description}</Dialog.Description>}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </ModalFrame>
  );
}
