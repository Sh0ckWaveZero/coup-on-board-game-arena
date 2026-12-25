import { m } from "../../../paraglide/messages";
import { useAppView } from "../appView";

export function useLanguageToggle() {
  const { setLang } = useAppView();
  return () => setLang((l) => (l === "en" ? "th" : "en"));
}

export function useMotionToggle() {
  const { reduceMotion, setReduceMotion, showToast } = useAppView();
  return () => {
    const next = !reduceMotion;
    setReduceMotion(next);
    showToast(next ? m["app.fx_toast_off"]() : m["app.fx_toast_on"](), false);
  };
}

export function useChatToggle() {
  const { audioMenuRef, setChatOpen } = useAppView();
  return () => {
    if (audioMenuRef.current) audioMenuRef.current.open = false;
    setChatOpen((open) => !open);
  };
}
