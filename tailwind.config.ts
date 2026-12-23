import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import defaults from "tailwindcss/colors";

/**
 * Theme tokens. Every surface/text/tone colour the UI uses is a CSS variable, so the same classes
 * render the dark "cyber-executive" look or a high-contrast light look:
 *  - `ink-*`  surfaces and borders (950 = page, 900 = panel, 850 = input, 700/600 = borders)
 *  - `white`  strongest foreground (headings)
 *  - slate / sky / emerald / amber / rose / violet: Tailwind's scales. In light mode each scale is
 *    mirrored (300 ↔ 700, 200 ↔ 800, …) so "light text on dark" becomes "dark text on light".
 * Values are written as space-separated RGB channels so opacity modifiers (`bg-ink-900/80`) work.
 */
type Scale = Record<string, string>;
const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"] as const;
const TONES = ["slate", "sky", "emerald", "amber", "rose", "violet"] as const;

const INK_DARK: Scale = { 950: "#030712", 900: "#060d1f", 850: "#0a1429", 800: "#0d1a33", 700: "#13233f", 600: "#1c3157", 500: "#2a4572" };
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
    const scale = defaults[tone] as Scale;
    SHADES.forEach((s, i) => {
      out[`--c-${tone}-${s}`] = rgb(scale[mode === "dark" ? s : SHADES[SHADES.length - 1 - i]]);
    });
  }
  out["--c-white"] = rgb(mode === "dark" ? "#ffffff" : "#0b1324");
  out["--c-black"] = rgb(mode === "dark" ? "#000000" : "#0f172a");
  out["--c-accent"] = rgb(mode === "dark" ? "#38bdf8" : "#0369a1");
  out["--c-accent-soft"] = rgb(mode === "dark" ? "#0ea5e9" : "#0284c7");
  out["--c-accent-glow"] = rgb(mode === "dark" ? "#7dd3fc" : "#075985");
  out["--c-on-accent"] = rgb(mode === "dark" ? "#030712" : "#ffffff");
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
      boxShadow: { glow: "0 0 0 1px rgb(var(--c-accent) / .25), 0 8px 30px -12px rgb(var(--c-accent) / .35)" },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({ ":root, html.dark": vars("dark"), "html.light": vars("light") });
    }),
  ],
} satisfies Config;
