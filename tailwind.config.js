/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        // Primary: aubergine (muted, warm plum-aubergine)
        aubergine: {
          50: '#f7f4f6',
          100: '#efe7ec',
          200: '#ddc8d6',
          300: '#c69fb5',
          400: '#a86f90',
          500: '#8c5274',
          600: '#74405f',
          700: '#5e324d',
          800: '#4a283e',
          900: '#3a2132',
          950: '#2a1725',
        },
        // Neutral: warm greys
        warm: {
          50: '#faf9f7',
          100: '#f3f1ed',
          200: '#e5e1da',
          300: '#d2ccbf',
          400: '#b3a996',
          500: '#978b74',
          600: '#7c7060',
          700: '#635a4d',
          800: '#4d463d',
          900: '#332f29',
          950: '#1d1b17',
        },
        // Positive: restrained sage
        sage: {
          50: '#f4f7f4',
          100: '#e5ece4',
          200: '#cad9c8',
          300: '#a3bda1',
          400: '#779874',
          500: '#597d58',
          600: '#466446',
          700: '#3a503b',
          800: '#304030',
          900: '#293529',
        },
        // Warning: muted amber
        amber: {
          50: '#fbf7ef',
          100: '#f5ecd9',
          200: '#ecd7b0',
          300: '#dfba7e',
          400: '#d29e52',
          500: '#c08638',
          600: '#a06a2c',
          700: '#7f5027',
          800: '#674226',
          900: '#553722',
        },
        // Error: muted coral
        coral: {
          50: '#fdf4f2',
          100: '#fbe5e1',
          200: '#f7cdc5',
          300: '#f1a99b',
          400: '#e87e68',
          500: '#dc5c43',
          600: '#c74530',
          700: '#a53626',
          800: '#863022',
          900: '#6f2c20',
        },
      },
      borderRadius: {
        'xl': '0.875rem',
        '2xl': '1.125rem',
        '3xl': '1.5rem',
      },
      boxShadow: {
        'soft': '0 1px 2px rgba(29, 27, 23, 0.05), 0 2px 8px rgba(29, 27, 23, 0.05)',
        'raised': '0 2px 4px rgba(29, 27, 23, 0.06), 0 8px 24px rgba(29, 27, 23, 0.08)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.3s ease-out both',
        'slide-up': 'slide-up 0.4s ease-out both',
      },
    },
  },
  plugins: [],
};
