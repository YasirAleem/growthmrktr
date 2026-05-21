import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        dark: {
          bg: '#0d1117',
          sidebar: '#161b22',
          card: '#1c2128',
          border: '#30363d',
          hover: '#21262d',
        },
        brand: {
          green: '#3fb950',
          'green-dim': '#2ea043',
          blue: '#58a6ff',
          orange: '#f78166',
          red: '#f85149',
          yellow: '#e3b341',
          purple: '#bc8cff',
        },
        text: {
          primary: '#e6edf3',
          secondary: '#8b949e',
          muted: '#484f58',
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
