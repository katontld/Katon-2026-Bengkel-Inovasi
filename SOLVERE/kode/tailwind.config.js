/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "#0EA5E9",
        secondary: "#10B981",
        warning: "#F59E0B",
        danger: "#EF4444",
        'bg-dark': "#0F172A",
        'bg-card': "#1E293B",
        'text-light': "#F1F5F9",
      },
    },
  },
  plugins: [],
}
