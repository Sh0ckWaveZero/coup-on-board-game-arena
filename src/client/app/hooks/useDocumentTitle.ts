import { useEffect } from "react";
import { m } from "../../../paraglide/messages";
import type { Lang } from "../../../shared/engine";
import type { ScreenMode } from "../model";

/** Names the tab after the screen, in the chosen language. */
export function useDocumentTitle(screen: ScreenMode, lang: Lang) {
  useEffect(() => {
    const locale = { locale: lang };
    const base = m["app.document_title"]({}, locale);
    const section = screen === "lobby" ? m["app.title_lobby"]({}, locale) : screen === "game" ? m["app.title_game"]({}, locale) : null;
    document.title = section ? `${section} · ${base}` : base;
  }, [screen, lang]);
}
