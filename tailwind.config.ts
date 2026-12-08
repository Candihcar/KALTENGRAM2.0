import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: '#2AABEE',
        'primary-hover': '#229ED9',
        secondary: '#6C8BD6',
        bg: {
          DEFAULT: '#17212B',
          dark: '#0E1621',
          light: '#1F2C36',
          hover: '#232E3C',
          chat: '#0E1621',
          panel: '#17212B',
        },
        text: {
          DEFAULT: '#F5F7FA',
          secondary: '#8B9AA7',
          muted: '#6B7C8A',
        },
        message: {
          out: '#2B5278',
          in: '#182533',
        },
        success: '#3DDC84',
        danger: '#E35D6A',
        warning: '#F0B429',
        border: 'rgba(255,255,255,0.08)',
      },
      boxShadow: {
        panel: '0 1px 2px rgba(0,0,0,0.24)',
        float: '0 8px 24px rgba(0,0,0,0.28)',
      },
      animation: {
        'fade-in': 'fadeIn 0.18s ease-out',
        'slide-up': 'slideUp 0.18s ease-out',
        'pulse-dot': 'pulseDot 1.4s infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseDot: {
          '0%, 100%': { opacity: '0.4' },
          '50%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
export default config
