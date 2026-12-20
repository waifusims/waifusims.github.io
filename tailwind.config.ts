import type { Config } from "tailwindcss";

export default {
  content: [
    "./src/react/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        uni: {
          accent: "#e4002b",
          "accent-bright": "#ff2142",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
