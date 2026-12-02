import { loadFont } from '@remotion/google-fonts/Inter';

// Inter is the FROVO product typeface (see index.html).
export const { fontFamily: INTER } = loadFont('normal', {
  weights: ['400', '500', '600', '700', '800', '900'],
  subsets: ['latin'],
});

export const C = {
  bg: '#050506',
  graphite: '#0e0e11',
  graphite2: '#16161a',
  hair: 'rgba(255,255,255,0.10)',
  white: '#ffffff',
  muted: 'rgba(255,255,255,0.52)',
  // product UI (from src/styles.css, BentoGrid, TaskCard, taskHelpers)
  ui: {
    page: '#f6f7f9',
    card: '#ffffff',
    border: '#E9F2F6',
    line: '#e5e7eb',
    text: '#111827',
    sub: '#6b7280',
    faint: '#9ca3af',
    primary: '#171717',
    soft: '#f3f4f6',
    high: { bg: '#fee2e2', fg: '#dc2626' },
    med: { bg: '#fed7aa', fg: '#ea580c' },
    low: { bg: '#dcfce7', fg: '#16a34a' },
    blue: '#2563eb',
    violet: '#7c3aed',
    green: '#16a34a',
    amber: '#f59e0b',
    red: '#dc2626',
  },
};

export const EASE = {
  out: (t: number) => 1 - Math.pow(1 - t, 4),
  inOut: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2),
  in: (t: number) => t ** 4,
  expoOut: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  expoIn: (t: number) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
};
