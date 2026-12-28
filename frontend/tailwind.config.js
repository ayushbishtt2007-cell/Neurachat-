/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        background: '#090A0D',
        sidebar: '#08090C',
        surface: {
          main: '#111216',
          secondary: '#16171D',
          hover: '#1D1F27',
          card: '#13141A',
        },
        accent: {
          primary: '#7A88FF',
          'primary-hover': '#8D99FF',
          secondary: '#4EE1B8',
          button: '#828FF8',
        },
        text: {
          main: '#F3F4F6',
          muted: '#9CA3AF',
          dim: '#6B7280',
        },
        border: {
          card: 'rgba(255, 255, 255, 0.08)',
          light: 'rgba(255, 255, 255, 0.12)',
        }
      },
      fontFamily: {
        serif: ['Newsreader', 'Georgia', 'serif'],
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      }
    },
  },
  plugins: [],
}

