import { useAppView } from "../appView";

export function useLanguageToggle() {
  const { setLang } = useAppView();
  return () => setLang((l) => (l === "en" ? "th" : "en"));
}

export function useChatToggle() {
  const { audioMenuRef, setChatOpen } = useAppView();
  return () => {
    if (audioMenuRef.current) audioMenuRef.current.open = false;
    setChatOpen((open) => !open);
  };
}
