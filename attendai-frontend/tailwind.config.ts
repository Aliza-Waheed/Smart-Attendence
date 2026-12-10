import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Brand palette - University of Haripur green, deepening to forest for dark surfaces
        brand: {
          50: "#E9F6EE",
          100: "#CDEBD8",
          200: "#9DD6B2",
          300: "#66BE88",
          400: "#2FA463",
          500: "#0F8A47",
          600: "#0B703A",
          700: "#08592F",
          800: "#064424",
          900: "#032B17",
        },
        ink: {
          50: "#F5F7FA",
          100: "#E9EDF3",
          200: "#D2D9E4",
          300: "#A3ADBF",
          400: "#6E7889",
          500: "#4C5566",
          600: "#3A4250",
          700: "#272D38",
          800: "#171B22",
          900: "#0B0E13",
        },
        canvas: {
          DEFAULT: "#F1F6F2", // cool off-white background
          alt: "#E4EDE6",
        },
        glass: {
          DEFAULT: "rgba(255, 255, 255, 0.66)",
          strong: "rgba(255, 255, 255, 0.86)",
          dark: "rgba(3, 43, 23, 0.55)",
        },
        accent: {
          amber: "#E0922A",
          rose: "#FF3B57",
          ocean: "#0F8A47",
          violet: "#5E5CE6",
          teal: "#30C8C9",
        },
      },
      fontFamily: {
        // Distinctive editorial + technical pairing
        display: ["'Instrument Serif'", "Georgia", "serif"],
        sans: ["'Geist'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "'IBM Plex Mono'", "monospace"],
      },
      borderRadius: {
        xl: "14px",
        "2xl": "20px",
        "3xl": "28px",
      },
      boxShadow: {
        glass: "0 1px 2px rgba(6, 68, 36, 0.05), 0 8px 24px rgba(6, 68, 36, 0.08)",
        "glass-lg": "0 2px 4px rgba(6, 68, 36, 0.07), 0 18px 44px rgba(6, 68, 36, 0.14)",
        inset: "inset 0 1px 0 rgba(255, 255, 255, 0.7)",
        glow: "0 0 0 1px rgba(15, 138, 71, 0.18), 0 8px 30px rgba(15, 138, 71, 0.22)",
      },
      backgroundImage: {
        "grain":
          "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.04 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
      },
      keyframes: {
        // QR scanner laser line
        scan: {
          "0%, 100%": { top: "0%" },
          "50%": { top: "calc(100% - 2px)" },
        },
        // Geofence "you are here" pulse
        "ping-soft": {
          "0%": { transform: "scale(1)", opacity: "0.6" },
          "100%": { transform: "scale(2.2)", opacity: "0" },
        },
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          "0%": { opacity: "0", transform: "scale(0.96) translateY(6px)" },
          "100%": { opacity: "1", transform: "scale(1) translateY(0)" },
        },
        "slide-in": {
          "0%": { opacity: "0", transform: "translateX(-10px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.6" },
        },
      },
      animation: {
        "ping-soft": "ping-soft 1.8s cubic-bezier(0, 0, 0.2, 1) infinite",
        "fade-up": "fade-up 0.5s cubic-bezier(0.22, 1, 0.36, 1) both",
        "scale-in": "scale-in 0.4s cubic-bezier(0.22, 1, 0.36, 1) both",
        "slide-in": "slide-in 0.4s cubic-bezier(0.22, 1, 0.36, 1) both",
        float: "float 5s ease-in-out infinite",
        shimmer: "shimmer 2.4s linear infinite",
        "pulse-soft": "pulse-soft 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
export default config;
