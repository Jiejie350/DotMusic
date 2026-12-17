import { useEffect, useState } from 'react';
import DotMedia from '../modules/dot-media';

export type Gradient = [string, string, string];
const cache = new Map<string, Gradient>();

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = (c: number[]) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const shade = (h: string, k: number) => hex(rgb(h).map(v => v * k));
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };

/** Player background colors taken from the cover: one color at the top, a deeper one at the bottom. */
export function usePalette(art?: string): Gradient | null {
  const [g, setG] = useState<Gradient | null>(art ? cache.get(art) ?? null : null);
  useEffect(() => {
    if (!art || !/^(https?|file):/.test(art)) { setG(null); return; }
    const hit = cache.get(art);
    if (hit) { setG(hit); return; }
    let live = true;
    DotMedia?.palette?.(art).then(([c1, c2]) => {
      if (!c1) return;
      const top = shade(c2 || c1, c2 ? 0.75 : 0.7);
      const bottom = shade(c1, 0.38);
      const out: Gradient = [top, mix(top, bottom, 0.5), bottom];
      cache.set(art, out);
      if (live) setG(out);
    }).catch(() => {});
    return () => { live = false; };
  }, [art]);
  return g;
}
