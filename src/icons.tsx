import React from 'react';
import Svg, { Path } from 'react-native-svg';

// The app's own icon set: 24x24, rounded 2px strokes.
const P = {
  music: 'M9 18V5l11-2v13 M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M20 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  heart: 'M12 20.5C6 16 3 12.5 3 9a4.7 4.7 0 0 1 9-2a4.7 4.7 0 0 1 9 2c0 3.500-3 7-9 11.500z',
  more: 'M12 5h.01 M12 12h.01 M12 19h.01',
  down: 'M12 4v16 M5 13l7 7l7-7',
  download: 'M12 3v12 M7 10l5 5l5-5 M5 21h14',
  lyrics: 'M4 4h16v12H10l-6 5z M8 8.500h8 M8 12h5',
  plus: 'M12 5v14 M5 12h14',
  queue: 'M4 6h16 M4 12h16 M4 18h10',
  shuffle: 'M3 6h3c6 0 6 12 12 12h3 M18 15l3 3l-3 3 M3 18h3c6 0 6-12 12-12h3 M18 3l3 3l-3 3',
  repeat: 'M17 2l4 4l-4 4 M3 11V9a3 3 0 0 1 3-3h15 M7 22l-4-4l4-4 M21 13v2a3 3 0 0 1-3 3H3',
  repeatOne: 'M17 2l4 4l-4 4 M3 11V9a3 3 0 0 1 3-3h15 M7 22l-4-4l4-4 M21 13v2a3 3 0 0 1-3 3H3 M10.500 10.500l1.500-1v5',
  check: 'M5 12.500l5 5l9-10',
  close: 'M6 6l12 12 M18 6L6 18',
  loading: 'M12 3a9 9 0 1 1-9 9',
  circle: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0',
  play: 'M7 4l13 8l-13 8z',
  chevron: 'M9 5l7 7l-7 7',
  library: 'M4 4v16 M9 4v16 M14 5l5 15',
  history: 'M3 12a9 9 0 1 0 3-6.700 M3 3v5h5 M12 7v5l3 2',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1 M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  user: 'M16 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M4 21c0-4 4-6 8-6s8 2 8 6',
  like: 'M7 10v11H3V10z M7 10l4-7c2 0 3 1 2.500 3L13 9h6c1.500 0 2.500 1 2 2.500l-2 8c-.3 1-1 1.500-2 1.500H7',
  sparkle: 'M12 3l2 7l7 2l-7 2l-2 7l-2-7l-7-2l7-2z',
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v3',
  bolt: 'M13 2L4 14h7l-1 8l9-12h-7z',
  wave: 'M3 12h.01 M7 8v8 M11 4v16 M15 7v10 M19 10v4',
  star: 'M12 3l2.800 5.800l6.200.9l-4.500 4.400l1 6.200L12 17.400l-5.500 2.900l1-6.200L3 9.700l6.200-.9z',
  moon: 'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z',
  target: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0',
  sun: 'M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.500 1.500 M17.500 17.500L19 19 M19 5l-1.500 1.500 M6.500 17.500L5 19',
  disc: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M14 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
};

export type IconName = keyof typeof P;
export function Icon({ name, size = 24, tint = '#FFFFFF', filled }: { name: IconName; size?: number; tint?: string; filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={P[name]} stroke={tint} strokeWidth={name === 'more' ? 3 : 2} strokeLinecap="round" strokeLinejoin="round" fill={filled ? tint : 'none'} />
    </Svg>
  );
}
