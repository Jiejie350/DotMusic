import { Easing } from 'react-native';

// One hue for every shade: neutrals, dim text, lines, accent and shadows all sit at 357deg.
const HUE = 357;
export const hsl = (s: number, l: number, a = 1) => `hsla(${HUE}, ${s}%, ${l}%, ${a})`;

export const color = {
  bg: hsl(4, 2),
  surface: hsl(4, 8),
  line: hsl(4, 16),
  dotOff: hsl(4, 28),
  dim: hsl(4, 66),      // body-dim text, high enough contrast for 12px+
  text: hsl(4, 96),
  accent: hsl(80, 47),
  accentText: hsl(85, 62),
};

// Shadows are tinted with the same hue instead of pure black.
export const glow = { shadowColor: hsl(90, 30), elevation: 12 };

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
    colors.push(hsl(4, 2, +(1 - smooth(t)).toFixed(3)));
    locations.push(t);
  }
  return {
    colors: colors as [string, string, ...string[]],
    locations: locations as [number, number, ...number[]],
  };
}
