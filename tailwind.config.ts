import type { Config } from "tailwindcss";

// Dark-blue, minimalist "cyber-executive" palette.
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#030712", 900: "#060d1f", 850: "#0a1429", 800: "#0d1a33", 700: "#13233f", 600: "#1c3157", 500: "#2a4572" },
        accent: { DEFAULT: "#38bdf8", soft: "#0ea5e9", glow: "#7dd3fc" },
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "Tahoma", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Cascadia Code", "Consolas", "monospace"],
      },
      boxShadow: { glow: "0 0 0 1px rgba(56,189,248,.25), 0 8px 30px -12px rgba(56,189,248,.35)" },
    },
  },
  plugins: [],
} satisfies Config;
