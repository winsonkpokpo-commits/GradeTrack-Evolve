import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Bleu nuit de GradeTrack : remplace l'indigo de Tailwind partout où il sert déjà.
        indigo: {
          50: "#eef3f8",
          100: "#dfe8f2",
          200: "#c6d5e6",
          300: "#a3bbd6",
          400: "#7396bf",
          500: "#4373a6",
          600: "#2a5c96",
          700: "#1f4a7c",
          800: "#183961",
          900: "#12294b",
          950: "#0d1f3c",
        },
        // Fonds doux des grands blocs, et leur version foncée pour les traits et le texte.
        sauge: { DEFAULT: "#cfe6e1", clair: "#a9dcd3", fonce: "#1c5f56" },
        sable: { DEFAULT: "#f4ddb8" },
        terre: { DEFAULT: "#f1d8cd", fonce: "#8f3f26" },
      },
      fontFamily: {
        sans: ["var(--police-texte)", "ui-sans-serif", "system-ui", "sans-serif"],
        titre: ["var(--police-titre)", "var(--police-texte)", "ui-sans-serif", "sans-serif"],
      },
      boxShadow: {
        soft: "0 1px 2px 0 rgb(15 23 42 / 0.04), 0 4px 16px -4px rgb(15 23 42 / 0.06)",
        card: "0 1px 3px 0 rgb(15 23 42 / 0.05), 0 1px 2px -1px rgb(15 23 42 / 0.05)",
      },
      keyframes: {
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in-right": {
          "0%": { opacity: "0", transform: "translateX(20px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 180ms ease-out",
        "slide-in-right": "slide-in-right 220ms cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
