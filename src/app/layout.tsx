import type { Metadata } from "next";
import { getPrefs } from "@/server/prefs";
import { dirOf, LANG_COOKIE, THEME_COOKIE } from "@/lib/i18n";
import { PrefControls, PrefsProvider } from "@/components/prefs";
import { SystemNotice } from "@/components/system-notice";
import { databaseUrlProblem } from "@/server/db";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getPrefs();
  return {
    title: { default: t("brand"), template: `%s · ${t("brand")}` },
    description:
      lang === "ar"
        ? "إدارة العملاء والعقود والعلاقات العامة والعمليات لشركات المجموعة الست"
        : "CRM, contracts, PR and operations for Plan B, Lead Organization, Pixel Studio, Lead Events, HIS Habib Institution Solutions and Vibes",
  };
}

/**
 * Runs before first paint. The server already rendered with the cookie values, so normally this only
 * mirrors them into localStorage. If the cookies are gone but localStorage still has a choice (cleared
 * cookies, new session), it restores the cookies and applies the theme at once; a language mismatch
 * needs one reload so the server can render the other language.
 */
const SYNC = `(function(){try{
var d=document.documentElement,ck=document.cookie,L="${LANG_COOKIE}",T="${THEME_COOKIE}";
function has(n){return ck.indexOf(n+"=")>-1}
function put(n,v){document.cookie=n+"="+v+"; path=/; max-age=31536000; samesite=lax"}
var t=localStorage.getItem(T),l=localStorage.getItem(L);
if(!has(T)&&(t==="dark"||t==="light")){d.classList.remove("dark","light");d.classList.add(t);put(T,t)}
else{localStorage.setItem(T,d.classList.contains("light")?"light":"dark")}
if(!has(L)&&(l==="ar"||l==="en")){put(L,l);if(l!==d.lang){location.reload()}}
else{localStorage.setItem(L,d.lang)}
}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, theme, t } = await getPrefs();
  // Without a usable DATABASE_URL every page would throw on its first query; show setup steps instead.
  const dbProblem = databaseUrlProblem();
  return (
    <html lang={lang} dir={dirOf(lang)} className={theme} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SYNC }} />
        <meta name="theme-color" content="#0c1220" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" />
      </head>
      <body className="min-h-screen font-sans">
        <PrefsProvider lang={lang} theme={theme}>
          {dbProblem ? (
            <>
              <div className="flex justify-end gap-1 p-3">
                <PrefControls />
              </div>
              <SystemNotice title={t("sys.setupTitle")}>
                <p>{t(dbProblem === "missing" ? "sys.setupMissing" : "sys.setupInvalid")}</p>
                <p>{t("sys.setupSteps")}</p>
              </SystemNotice>
            </>
          ) : (
            children
          )}
        </PrefsProvider>
      </body>
    </html>
  );
}
