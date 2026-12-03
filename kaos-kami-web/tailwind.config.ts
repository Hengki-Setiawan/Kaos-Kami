import type { Config } from "tailwindcss";

const config: Config = {
  // Keputusan owner #15=A (23 Okt 2026): dark: HARUS mengikuti kedua tema gelap
  // aplikasi ([data-theme=obsidian] dan [data-theme=concrete]), BUKAN OS.
  darkMode: [
    "variant",
    [
      "&:where([data-theme=obsidian], [data-theme=obsidian] *)",
      "&:where([data-theme=concrete], [data-theme=concrete] *)",
    ],
  ],
  content: [
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--color-canvas)",
        surface: "var(--color-surface)",
        "surface-elevated": "var(--color-surface-elevated)",
        "text-primary": "var(--color-text-primary)",
        "text-muted": "var(--color-text-muted)",
        "brand-accent": "var(--color-brand-accent)",
        success: "var(--color-success)",
        "border-subtle": "var(--color-border-subtle)",
        "border-strong": "var(--color-border-strong)",
      },
      fontFamily: {
        display: ["var(--font-display)", "var(--font-sans)", "sans-serif"],
        // Opsi A (2-font global): Plus Jakarta Sans dipakai untuk UI & angka
        // (tabular-nums) agar seluruh website konsisten tanpa Consolas/Courier.
        mono: ["var(--font-sans)", "sans-serif"],
        sans: ["var(--font-sans)", "sans-serif"],
      },
      transitionTimingFunction: {
        "out-expo": "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
