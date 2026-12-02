/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./src/sidepanel/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'book-canvas': '#171614',
        'book-surface': '#1F1D1A',
        'book-border': '#2E2B26',
        'book-text': '#D9D3C7',
        'book-muted': '#8E877B',
        'book-accent': '#D49B54',
      },
    },
  },
  plugins: [],
};
