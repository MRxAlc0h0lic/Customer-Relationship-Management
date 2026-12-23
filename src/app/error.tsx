"use client";

import { useEffect } from "react";
import { usePrefs } from "@/components/prefs";
import { SystemNotice } from "@/components/system-notice";

/**
 * Catches server-side exceptions from any page below the root layout (for example a database outage
 * mid-session) and shows a bilingual retry screen instead of Next's bare "Application error" page.
 */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = usePrefs();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <SystemNotice
      tone="rose"
      title={t("sys.errorTitle")}
      actions={
        <>
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            {t("sys.retry")}
          </button>
          <a href="/" className="btn btn-ghost">
            {t("sys.home")}
          </a>
        </>
      }
    >
      <p>{t("sys.errorBody")}</p>
      {error.digest && (
        <p className="text-xs text-slate-500">
          {t("sys.ref")}: <span dir="ltr" className="font-mono">{error.digest}</span>
        </p>
      )}
    </SystemNotice>
  );
}
