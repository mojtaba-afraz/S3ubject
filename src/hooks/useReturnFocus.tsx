import { useRef, useState, type RefObject } from "react";

/**
 * Focus return for dialogs. Our dialogs open from shortcuts and from other
 * dialogs, and Radix's own return can drop focus on the page body. This
 * remembers what had focus when the dialog's content first rendered (render
 * runs before any field in it autofocuses) and puts focus back on close.
 */
export function useReturnFocus(onCloseAutoFocus?: (e: Event) => void) {
  const returnTo = useRef<HTMLElement | null>(null);
  const memo = <RememberFocus into={returnTo} />;
  const onClose = (e: Event) => {
    onCloseAutoFocus?.(e);
    const el = returnTo.current;
    if (e.defaultPrevented || !el?.isConnected) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
  };
  return { memo, onClose };
}

/** Rendered inside the dialog content, so it mounts each time it opens. */
function RememberFocus({ into }: { into: RefObject<HTMLElement | null> }) {
  useState(() => {
    const el = document.activeElement;
    into.current = el instanceof HTMLElement && el !== document.body ? el : null;
  });
  return null;
}
