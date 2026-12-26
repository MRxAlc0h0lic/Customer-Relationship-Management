import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import defaults from "tailwindcss/colors";
import { PLANB } from "./src/lib/theme";

/**
 * Theme tokens. Every surface/text/tone colour the UI uses is a CSS variable, so the same classes
 * render a Gemini-style graphite dark look or a clean, high-contrast light look:
 *  - `ink-*`  surfaces and borders (950 = page, 900 = panel, 850 = input, 700/600 = borders)
 *  - `white`  strongest foreground (headings)
 *  - slate / sky / emerald / amber / rose / violet: Tailwind's scales. In light mode each scale is
 *    mirrored (300 ↔ 700, 200 ↔ 800, …) so "light text on dark" becomes "dark text on light".
 *    In dark mode `slate` (the text/greys scale) uses neutral greys so nothing reads blue-tinted.
 * Values are written as space-separated RGB channels so opacity modifiers (`bg-ink-900/80`) work.
 */
type Scale = Record<string, string>;
const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"] as const;
const TONES = ["slate", "sky", "emerald", "amber", "rose", "violet"] as const;

// Plan B navy surfaces: page #0c1220, solid panel #161d2c; glass panels use PLANB.card on top.
const INK_DARK: Scale = { 950: PLANB.page, 900: PLANB.cardSolid, 850: "#121a2a", 800: "#1c2536", 700: "#263043", 600: "#334056", 500: "#5b6b85" };
// Text scale for dark mode: Plan B off-white text and muted blue-grey.
const NEUTRAL_DARK: Scale = { 50: "#f8fafc", 100: PLANB.text, 200: PLANB.text, 300: "#c9d2e0", 400: PLANB.muted, 500: "#7d8aa0", 600: "#5b6b85", 700: "#3a465c", 800: "#263043", 900: "#161d2c", 950: PLANB.page };
const INK_LIGHT: Scale = { 950: "#f4f7fb", 900: "#ffffff", 850: "#f8fafc", 800: "#eef3f9", 700: "#e2e8f0", 600: "#cbd5e1", 500: "#94a3b8" };

const rgb = (hex: string) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};
const v = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

function vars(mode: "dark" | "light") {
  const out: Record<string, string> = {};
  const ink = mode === "dark" ? INK_DARK : INK_LIGHT;
  for (const [k, hex] of Object.entries(ink)) out[`--c-ink-${k}`] = rgb(hex);
  for (const tone of TONES) {
    const scale = mode === "dark" && tone === "slate" ? NEUTRAL_DARK : (defaults[tone] as Scale);
    SHADES.forEach((s, i) => {
      out[`--c-${tone}-${s}`] = rgb(scale[mode === "dark" ? s : SHADES[SHADES.length - 1 - i]]);
    });
  }
  out["--c-white"] = rgb(mode === "dark" ? PLANB.text : "#0b1324"); // off-white headings in dark
  out["--c-black"] = rgb(mode === "dark" ? "#000000" : "#0f172a");
  // Plan B: teal accent on navy; deep brand blue on white. Brand blue drives primary buttons.
  out["--c-accent"] = rgb(mode === "dark" ? PLANB.teal : PLANB.brand);
  out["--c-accent-soft"] = rgb(PLANB.blue);
  out["--c-accent-glow"] = rgb(mode === "dark" ? "#7fe3d6" : "#062e6f");
  out["--c-on-accent"] = rgb("#ffffff");
  out["--c-brand"] = rgb(PLANB.brand);
  return out;
}

const tokenScale = (name: string) => Object.fromEntries(SHADES.map((s) => [s, v(`${name}-${s}`)]));

export default {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: ["class", "html.dark"],
  theme: {
    extend: {
      colors: {
        ink: Object.fromEntries(Object.keys(INK_DARK).map((k) => [k, v(`ink-${k}`)])),
        accent: { DEFAULT: v("accent"), soft: v("accent-soft"), glow: v("accent-glow"), fg: v("on-accent") },
        brand: v("brand"),
        white: v("white"),
        black: v("black"),
        ...Object.fromEntries(TONES.map((t) => [t, tokenScale(t)])),
      },
      fontFamily: {
        sans: ["IBM Plex Sans Arabic", "Inter", "Segoe UI", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Cascadia Code", "Consolas", "monospace"],
      },
      borderRadius: { tile: "22px", shell: "30px", box: "18px" },
      // Subtle elevation instead of a neon glow.
      boxShadow: { glow: "0 1px 2px rgb(0 0 0 / .25), 0 0 0 1px rgb(var(--c-accent) / .12)" },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({ ":root, html.dark": vars("dark"), "html.light": vars("light") });
    }),
  ],
} satisfies Config;
