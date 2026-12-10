import type { Config } from "tailwindcss";

/**
 * Ledgerly design tokens — see docs/design-system.md.
 *
 * Semantic tokens are defined as CSS variables in styles/globals.css and mapped
 * here, so light/dark themes and the user-selectable accent colour resolve
 * automatically at runtime without swapping Tailwind class names.
 */
const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Colours live in styles/globals.css under @theme inline — Tailwind v4
      // resolves opacity modifiers there, which <alpha-value> placeholders in a
      // JS config do not do.
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      fontSize: {
        // Typographic scale — 1rem = 16px, line-height 1.5.
        // Display sizes are reserved for the marketing hero and auth headline;
        // in-app h1 stays at 30px so a dense workspace still reads calmly.
        display: ["3.5rem", { lineHeight: "1.04", letterSpacing: "-0.035em", fontWeight: "650" }], // 56px
        h1: ["1.875rem", { lineHeight: "1.2", letterSpacing: "-0.025em", fontWeight: "640" }], // 30px
        h2: ["1.375rem", { lineHeight: "1.3", letterSpacing: "-0.02em", fontWeight: "640" }], // 22px
        h3: ["1.0625rem", { lineHeight: "1.4", letterSpacing: "-0.01em", fontWeight: "600" }], // 17px
        body: ["0.9375rem", { lineHeight: "1.6" }], // 15px
        caption: ["0.75rem", { lineHeight: "1.5" }], // 12px
        // 11px uppercase labels: sidebar group headings, table heads, eyebrows.
        micro: ["0.6875rem", { lineHeight: "1.4", letterSpacing: "0.08em" }],
      },
      borderRadius: {
        // 6px controls, 10px panels: precise without feeling like a 2014 admin
        // template. Pills stay rounded-full, inputs match their buttons.
        DEFAULT: "6px",
        xs: "3px",
        sm: "4px",
        md: "6px",
        lg: "10px",
        xl: "14px",
        "2xl": "20px",
      },
      boxShadow: {
        card: "0 1px 1px rgb(0 0 0 / 0.05), 0 8px 24px -16px rgb(0 0 0 / 0.45)",
        pop: "0 16px 40px -12px rgb(0 0 0 / 0.55), 0 2px 6px rgb(0 0 0 / 0.3)",
        focus: "0 0 0 3px rgb(var(--focus) / 0.35)",
        input: "0 1px 2px rgb(0 0 0 / 0.06)",
        modal: "0 24px 64px -16px rgb(0 0 0 / 0.6)",
        elevated: "0 2px 4px rgb(0 0 0 / 0.06), 0 16px 48px -20px rgb(0 0 0 / 0.6)",
        glow: "0 0 0 1px rgb(var(--accent) / 0.3), 0 12px 40px -12px rgb(var(--accent) / 0.35)",
      },
      animation: {
        "fade-in": "fadeIn 180ms ease-out",
        "fade-up": "fadeUp 320ms cubic-bezier(0.16, 1, 0.3, 1) both",
        "slide-up": "slideUp 220ms ease-out",
        shimmer: "shimmer 1.6s linear infinite",
        marquee: "marquee 32s linear infinite",
        float: "float 7s ease-in-out infinite",
      },
      keyframes: {
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        fadeUp: {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        slideUp: {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: { "0%": { backgroundPosition: "-400px 0" }, "100%": { backgroundPosition: "400px 0" } },
        // Marketing site: slow horizontal scroll for the tech-stack strip.
        marquee: { from: { transform: "translateX(0)" }, to: { transform: "translateX(-50%)" } },
        // Marketing site: gentle float for hero mockup accent cards.
        float: { "0%, 100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-8px)" } },
      },
    },
  },
  plugins: [],
};

export default config;
