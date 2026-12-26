import type { ReactNode } from "react";
import { PrefControls } from "./prefs";
import { BrandLogo } from "@/components/brand-logo";

// Fixed positions so server and client render the same decoration (no Math.random).
const DOTS = [
  [8, 14], [18, 72], [27, 35], [36, 88], [44, 9], [53, 61], [62, 24], [71, 80], [79, 42], [86, 12], [92, 66], [14, 50],
] as const;

/**
 * Plan B sign-in stage: drifting aurora blobs, twinkling dots, a slowly turning glass cube and a
 * dashed ring behind a centred glass card. CSS only (see `.auth-stage` in globals.css); all of it is
 * decoration (aria-hidden) and stops under prefers-reduced-motion.
 */
export function AuthStage({ children, color, company, corner, wide = false }: { children: ReactNode; color?: string; /** Company slug: its logo replaces the generic orb. */ company?: string; corner?: ReactNode; /** Wide stage for the public company launcher. */ wide?: boolean }) {
  return (
    <div className="auth-stage" style={color ? { ["--stage-accent" as string]: color } : undefined}>
      <div className="auth-deco" aria-hidden>
        <span className="aur a1" />
        <span className="aur a2" />
        <span className="aur a3" />
        <span className="dots">
          {DOTS.map(([x, y], i) => (
            <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${(i * 0.43) % 5}s` }} />
          ))}
        </span>
        <span className="cube" style={{ ["--s" as string]: "90px", ["--d" as string]: "26s", insetInlineStart: "12%", top: "18%" }}>
          <b /><b /><b /><b /><b /><b />
        </span>
        <span className="cube c2" style={{ ["--s" as string]: "56px", ["--d" as string]: "32s", insetInlineEnd: "14%", bottom: "16%" }}>
          <b /><b /><b /><b /><b /><b />
        </span>
        <span className="ring" style={{ width: "min(640px,120vw)", height: "min(640px,120vw)" }} />
        <span className="ring" style={{ width: "min(900px,170vw)", height: "min(900px,170vw)" }} />
      </div>
      <div className="absolute end-4 top-4 z-10 flex items-center gap-2">
        {corner}
        <PrefControls />
      </div>
      <div className={`stage ${wide ? "wide" : ""}`}>
        {!wide && company && <BrandLogo slug={company} size={76} className="mx-auto mb-5" decorative />}
        {!wide && !company && <span className="orb" aria-hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v18M5 8l7-5 7 5M7 21h10" />
          </svg>
        </span>}
        {children}
      </div>
    </div>
  );
}
