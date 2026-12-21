import { useEffectEvent, useLayoutEffect } from "react";

const openDialogs: symbol[] = [];
let previousOverflow = "";

export function useModalDismiss(open: boolean, onClose: () => void) {
  const close = useEffectEvent(onClose);

  useLayoutEffect(() => {
    if (!open) return;
    const dialog = Symbol();
    if (!openDialogs.length) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openDialogs.push(dialog);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && openDialogs.at(-1) === dialog) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      if (!openDialogs.length) document.body.style.overflow = previousOverflow;
    };
  }, [open]);
}
