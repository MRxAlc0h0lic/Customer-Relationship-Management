import type { Metadata } from "next";
import { LANG_COOKIE, THEME_COOKIE } from "@/lib/i18n";
import { DemoRoot } from "@/demo/views";
import "./globals.css";

// Root layout of the static GitHub Pages preview (STATIC_EXPORT=true only; see next.config.mjs).
export const metadata: Metadata = {
  title: { default: "Control Tower CRM — preview", template: "%s · Control Tower CRM preview" },
  description: "Static preview of Control Tower CRM with demo data for the six group companies.",
  robots: { index: false, follow: false },
};

/** Applies the saved theme and language before first paint (no cookies on a static host). */
const RESTORE = `(function(){try{var d=document.documentElement,t=localStorage.getItem("${THEME_COOKIE}"),l=localStorage.getItem("${LANG_COOKIE}");
if(t==="light"||t==="dark"){d.classList.remove("dark","light");d.classList.add(t)}
if(l==="ar"||l==="en"){d.lang=l;d.dir=l==="ar"?"rtl":"ltr"}}catch(e){}})();`;

export default function StaticRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: RESTORE }} />
      </head>
      <body className="min-h-screen font-sans">
        <DemoRoot>{children}</DemoRoot>
      </body>
    </html>
  );
}
