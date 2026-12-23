"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { dirOf, LANG_COOKIE, THEME_COOKIE, translator, type Lang, type T, type Theme } from "@/lib/i18n";

interface Prefs {
  lang: Lang;
  theme: Theme;
  t: T;
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
}

const Ctx = createContext<Prefs | null>(null);

function persist(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
  try {
    localStorage.setItem(name, value);
  } catch {
    /* storage disabled: the cookie still carries the preference */
  }
}

export function PrefsProvider({ lang: initialLang, theme: initialTheme, children }: { lang: Lang; theme: Theme; children: ReactNode }) {
  const router = useRouter();
  const [lang, setLangState] = useState(initialLang);
  const [theme, setThemeState] = useState(initialTheme);

  const setTheme = useCallback((next: Theme) => {
    const html = document.documentElement;
    html.classList.remove("dark", "light");
    html.classList.add(next);
    persist(THEME_COOKIE, next);
    setThemeState(next);
  }, []);

  const setLang = useCallback(
    (next: Lang) => {
      const html = document.documentElement;
      html.lang = next;
      html.dir = dirOf(next);
      persist(LANG_COOKIE, next);
      setLangState(next);
      router.refresh(); // re-render server components in the new language
    },
    [router],
  );

  const value = useMemo(() => ({ lang, theme, t: translator(lang), setLang, setTheme }), [lang, theme, setLang, setTheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): Prefs {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePrefs must be used inside PrefsProvider");
  return v;
}

/** Compact AR/EN and Dark/Light pills for the top bar. */
export function PrefControls() {
  const { lang, theme, t, setLang, setTheme } = usePrefs();
  return (
    <div className="flex items-center gap-2">
      <div className="pill" role="group" aria-label={t("pref.language")}>
        <button type="button" className="pill-opt" aria-pressed={lang === "ar"} onClick={() => lang !== "ar" && setLang("ar")} lang="ar">AR</button>
        <button type="button" className="pill-opt" aria-pressed={lang === "en"} onClick={() => lang !== "en" && setLang("en")} lang="en">EN</button>
      </div>
      <div className="pill" role="group" aria-label={t("pref.theme")}>
        <button type="button" className="pill-opt" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")} title={t("pref.dark")}>
          <span aria-hidden>☾</span><span className="hidden sm:inline"> {t("pref.dark")}</span>
        </button>
        <button type="button" className="pill-opt" aria-pressed={theme === "light"} onClick={() => setTheme("light")} title={t("pref.light")}>
          <span aria-hidden>☀</span><span className="hidden sm:inline"> {t("pref.light")}</span>
        </button>
      </div>
    </div>
  );
}
