/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // ── Base surfaces (warm charcoal family) ──────────────────────────────
        bg:          '#0E0C0A',   // deep warm near-black
        surface:     '#181410',   // sidebar, card faces
        'surface-2': '#211C16',   // inputs, hover rows
        'surface-3': '#2B2520',   // selected / active panels
        // ── Borders ───────────────────────────────────────────────────────────
        border:      '#342C22',   // default border (warm charcoal)
        'border-2':  '#4A4238',   // stronger separator
        // ── Accent (unchanged) ────────────────────────────────────────────────
        accent:        '#FF9550',
        'accent-dark': '#E07830',
        // ── Text ──────────────────────────────────────────────────────────────
        primary:   '#F0EBE3',   // warm white
        muted:     '#8A7C6E',   // warm medium grey
        'muted-2': '#574E43',   // dark warm grey for placeholders
        // ── Named grey steps (richer UI shading) ──────────────────────────────
        'stone-50':  '#F5F0EA',
        'stone-100': '#E8E0D6',
        'stone-200': '#C8BFB4',
        'stone-300': '#A89E92',
        'stone-400': '#887E72',
        'stone-500': '#6A6058',
        'stone-600': '#504840',
        'stone-700': '#383028',
        'stone-800': '#241E18',
        'stone-900': '#141008',
      },
      fontFamily: {
        sans: ['"Inter Variable"', '"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        // Warm glow (accent)
        glow:      '0 0 28px rgba(255, 149, 80, 0.30)',
        'glow-sm': '0 0 14px rgba(255, 149, 80, 0.20)',
        // Card shadows with warm inner edge
        card:      '0 4px 32px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,190,130,0.05)',
        'card-lg': '0 8px 56px rgba(0,0,0,0.60), inset 0 1px 0 rgba(255,190,130,0.07)',
        // Sidebar panel shadow
        sidebar:   '2px 0 24px rgba(0,0,0,0.35)',
      },
      backgroundImage: {
        'accent-gradient': 'linear-gradient(135deg, #FF9550, #E07830)',
        // Subtle warm-to-transparent for card faces
        'surface-warm':    'linear-gradient(145deg, rgba(255,180,120,0.03) 0%, transparent 45%)',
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
        fadeIn: {
          '0%':   { opacity: '0' },
          '100%': { opacity: '1' },
        },
        popIn: {
          '0%':   { opacity: '0', transform: 'translateY(8px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        sheetUp: {
          '0%':   { transform: 'translateY(100%)' },
          '100%': { transform: 'translateY(0)' },
        },
      },
      animation: {
        'slide-down': 'slideDown 0.28s ease-out',
        'slide-up':   'slideUp 0.28s ease-out',
        'fade-in':    'fadeIn 0.2s ease-out',
        'pop-in':     'popIn 0.24s cubic-bezier(0.16, 1, 0.3, 1)',
        'sheet-up':   'sheetUp 0.32s cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
}
