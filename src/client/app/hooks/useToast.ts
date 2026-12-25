import { useCallback, useRef, useState } from "react";

export type ShowToast = (text: string, isError?: boolean) => void;

/** Short notices time out. Errors stay until the player dismisses them or another message replaces them. */
export function useToast() {
  const [toast, setToast] = useState<{ id: number; text: string; isError: boolean } | null>(null);
  const toastTimerRef = useRef<number>(0);
  const toastIdRef = useRef(0);
  const showToast = useCallback((text: string, isError = true) => {
    window.clearTimeout(toastTimerRef.current);
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, text, isError });
    if (!isError) toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);
  return { toast, setToast, showToast };
}
