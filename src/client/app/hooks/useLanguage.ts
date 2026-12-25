import { useCallback, useEffect, useState } from "react";
import { m } from "../../../paraglide/messages";
import { getLocale, setLocale } from "../../../paraglide/runtime";
import { TEXT, type Lang } from "../../../shared/engine";

export function useLanguage() {
  const [lang, setLangState] = useState<Lang>(() => getLocale());
  const setLang = useCallback((update: (l: Lang) => Lang) => {
    const next = update(getLocale());
    setLocale(next, { reload: false });
    setLangState(next);
  }, []);
  const t = useCallback((key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key, [lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    const skipLink = document.querySelector(".skip-link");
    if (skipLink) skipLink.textContent = m["app.skip_to_content"]();
  }, [lang]);

  return { lang, setLang, t };
}
