export const VYBE_THEME = {
  colors: {
    bg: '#090A0C',
    surface: '#121418',
    surfaceElevated: '#1A1D24',
    border: '#262A33',
    text: '#F8FAFC',
    textMuted: '#94A3B8',
    accent: '#1DB954',       // Spotify / VYBE core
    snapYellow: '#FFFC00',     // Ephemeral story ring highlight
    instaRose: '#E1306C',      // Feed / reaction accent
    waTeal: '#00A884',         // Chat / presence / call accent
    danger: '#EF4444',
  },
  radii: {
    card: 20,
    bubble: 18,
    pill: 999,
  },
  spacing: {
    screenX: 16,
    cardPad: 14,
    gap: 12,
  },
} as const;