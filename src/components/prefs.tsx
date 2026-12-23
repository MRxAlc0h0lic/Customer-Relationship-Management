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
    // Swap the class with transitions suspended so every surface changes in the same frame.
    html.classList.add("theme-switching");
    html.classList.remove("dark", "light");
    html.classList.add(next);
    persist(THEME_COOKIE, next);
    setThemeState(next);
    requestAnimationFrame(() => requestAnimationFrame(() => html.classList.remove("theme-switching")));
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

/**
 * Top-bar toggles: two 28×28 icon buttons. One click flips EN ↔ AR (lang + dir change at once and
 * persist) or Dark ↔ Light (class swap, persisted, no transition flash). Each button shows what a click
 * switches to; the title / aria-label spell it out.
 */
export function PrefControls() {
  const { lang, theme, t, setLang, setTheme } = usePrefs();
  const nextLang: Lang = lang === "ar" ? "en" : "ar";
  const nextTheme: Theme = theme === "dark" ? "light" : "dark";
  const langHint = nextLang === "ar" ? "التبديل إلى العربية · Switch to Arabic" : "Switch to English · التبديل إلى الإنجليزية";
  const themeHint = `${t("pref.theme")}: ${nextTheme === "light" ? t("pref.light") : t("pref.dark")}`;
  return (
    <div className="flex items-center gap-1">
      <button type="button" className="pref-btn font-semibold" onClick={() => setLang(nextLang)} title={langHint} aria-label={langHint} lang={nextLang}>
        <span className="text-[11px] leading-none">{nextLang === "ar" ? "ع" : "EN"}</span>
      </button>
      <button type="button" className="pref-btn" onClick={() => setTheme(nextTheme)} title={themeHint} aria-label={themeHint} aria-pressed={theme === "light"}>
        {nextTheme === "light" ? (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
          </svg>
        )}
      </button>
    </div>
  );
}
