import { useCallback, useRef, useState } from "react";

export type ShowToast = (text: string, isError?: boolean) => void;

export function useToast() {
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);
  const toastTimerRef = useRef<number>(0);
  const showToast = useCallback((text: string, isError = true) => {
    window.clearTimeout(toastTimerRef.current);
    setToast({ text, isError });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);
  return { toast, setToast, showToast };
}
