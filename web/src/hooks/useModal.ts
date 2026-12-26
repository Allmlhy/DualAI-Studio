import { useLayoutEffect, useRef } from 'react';

// Native dialog keeps Tab inside the active modal and makes the rest of the UI inert.
export function useModal(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);
  return ref;
}
