/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        flicc: {
          bg: "#09090b",
          card: "#121217",
          border: "#27272a",
          emerald: "#10b981",
          rose: "#f43f5e",
          amber: "#f59e0b",
          indigo: "#6366f1",
          muted: "#71717a",
          highlight: "#18181b"
        }
      },
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"]
      }
    },
  },
  plugins: [],
};
