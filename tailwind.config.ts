import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import defaults from "tailwindcss/colors";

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

// Graphite surfaces: page #131314, panel #1e1f20, raised/hover #282a2c; soft neutral borders.
const INK_DARK: Scale = { 950: "#131314", 900: "#1e1f20", 850: "#1a1b1c", 800: "#282a2c", 700: "#333537", 600: "#444746", 500: "#5f6368" };
// Neutral grey text scale for dark mode (Gemini-like off-white → muted grey).
const NEUTRAL_DARK: Scale = { 50: "#f8f9fa", 100: "#f1f3f4", 200: "#e3e3e3", 300: "#c4c7c5", 400: "#a8abae", 500: "#8e918f", 600: "#5f6368", 700: "#444746", 800: "#303134", 900: "#202124", 950: "#131314" };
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
  out["--c-white"] = rgb(mode === "dark" ? "#f1f3f4" : "#0b1324"); // off-white headings in dark
  out["--c-black"] = rgb(mode === "dark" ? "#000000" : "#0f172a");
  // Soft blue accent (Gemini-like) in dark; accessible deep blue on white in light.
  out["--c-accent"] = rgb(mode === "dark" ? "#8ab4f8" : "#0b57d0");
  out["--c-accent-soft"] = rgb(mode === "dark" ? "#a8c7fa" : "#0842a0");
  out["--c-accent-glow"] = rgb(mode === "dark" ? "#c2e7ff" : "#062e6f");
  out["--c-on-accent"] = rgb(mode === "dark" ? "#062e6f" : "#ffffff");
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
        white: v("white"),
        black: v("black"),
        ...Object.fromEntries(TONES.map((t) => [t, tokenScale(t)])),
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "Tahoma", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Cascadia Code", "Consolas", "monospace"],
      },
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
