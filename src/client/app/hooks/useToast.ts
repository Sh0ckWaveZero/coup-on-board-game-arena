import { useCallback, useEffect, useRef, useState } from "react";
import type { GameNotice } from "../gameNotice";

export type ShowToast = (text: string, isError?: boolean) => void;

/** Short notices time out. Errors stay until the player dismisses them or another message replaces them.
    Each game notice is shown once. */
export function useToast(notice: GameNotice | null) {
  const [toast, setToast] = useState<{ id: number; text: string; isError: boolean } | null>(null);
  const toastIdRef = useRef(0);
  const showToast = useCallback((text: string, isError = true) => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, text, isError });
  }, []);

  useEffect(() => {
    if (!toast || toast.isError) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const noticedKeyRef = useRef("");
  const { key = "", text = "", silent = false } = notice ?? {};
  useEffect(() => {
    if (!key || noticedKeyRef.current === key) return;
    noticedKeyRef.current = key;
    if (!silent) showToast(text, false);
  }, [key, text, silent, showToast]);

  return { toast, setToast, showToast };
}
