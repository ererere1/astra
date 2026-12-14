import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#111111",
        muted: "#777777",
        line: "#E5E5E5",
        canvas: "#FAFAFA",
        panel: "#FFFFFF",
        sidebar: "#111111",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Calibri", "Carlito", "Liberation Sans", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,0.04)",
      },
      borderRadius: {
        xl: "0.875rem",
      },
    },
  },
  plugins: [],
};
export default config;
