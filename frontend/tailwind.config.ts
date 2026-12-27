import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#f6f1e7",
        ink: "#202923",
        leaf: "#23845B",
        mango: "#e07a3d",
        line: "#E8E8E3",
        forest: "#174C3C",
        forestHover: "#123C30",
        ivory: "#FAF9F6",
        mint: "#E7F3EE",
        danger: "#C94A43",
        muted: "#777F78",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Segoe UI", "sans-serif"],
        display: ["var(--font-manrope)", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
