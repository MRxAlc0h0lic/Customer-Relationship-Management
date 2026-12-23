import "server-only";
import { cookies } from "next/headers";
import { asLang, asTheme, LANG_COOKIE, THEME_COOKIE, translator, type Lang, type T, type Theme } from "@/lib/i18n";

/** UI preferences for server rendering, from cookies (set by the top-bar switches). */
export async function getPrefs(): Promise<{ lang: Lang; theme: Theme; t: T }> {
  const c = await cookies();
  const lang = asLang(c.get(LANG_COOKIE)?.value);
  return { lang, theme: asTheme(c.get(THEME_COOKIE)?.value), t: translator(lang) };
}
