/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg:          '#0C0C0C',
        surface:     '#141414',
        'surface-2': '#1C1C1C',
        border:      '#282828',
        'border-2':  '#333333',
        accent:      '#FF9550',
        'accent-dark': '#E07830',
        primary:     '#EDEDED',
        muted:       '#7C7C7C',
        'muted-2':   '#484848',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow:    '0 0 24px rgba(255, 149, 80, 0.25)',
        'glow-sm': '0 0 12px rgba(255, 149, 80, 0.15)',
        card:    '0 4px 24px rgba(0, 0, 0, 0.6)',
      },
      backgroundImage: {
        'accent-gradient': 'linear-gradient(135deg, #FF9550, #E07830)',
      },
      keyframes: {
        slideDown: {
          '0%':   { opacity: '0', transform: 'translateY(18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideUp: {
          '0%':   { opacity: '0', transform: 'translateY(-18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'slide-down': 'slideDown 0.28s ease-out',
        'slide-up':   'slideUp 0.28s ease-out',
      },
    },
  },
  plugins: [],
}
