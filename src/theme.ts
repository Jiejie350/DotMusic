import { Easing } from 'react-native';

// One hue for every shade: neutrals, dim text, lines, accent and shadows all sit at 357deg.
const HUE = 0; // Nothing-inspired monochrome UI with a restrained signal-red accent.
export const hsl = (s: number, l: number, a = 1) => `hsla(${HUE}, ${s}%, ${l}%, ${a})`;

export const color = {
  bg: '#050505',
  surface: '#171717',
  line: '#303030',
  dotOff: '#666666',
  dim: '#A6A6A6',      // neutral secondary text with readable contrast
  text: '#F5F5F5',
  accent: '#D71920',
  accentText: '#FF4545',
};

// Shadows are tinted with the same hue instead of pure black.
export const glow = { shadowColor: '#D71920', elevation: 5 };

export const GUTTER = 24;          // the single left edge everything aligns to
export const MIN_TEXT = 12;        // nothing smaller, nothing lighter than regular weight
export const mono = 'monospace';
export const ease = Easing.bezier(0.2, 0, 0, 1);

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Gradient stops that follow an ease curve, so the fade has no visible band. */
export function easedFade() {
  const n = 9;
  const colors: string[] = [];
  const locations: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    colors.push(`rgba(5,5,5,${+(1 - smooth(t)).toFixed(3)})`);
    locations.push(t);
  }
  return {
    colors: colors as [string, string, ...string[]],
    locations: locations as [number, number, ...number[]],
  };
}
