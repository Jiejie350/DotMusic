import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, TextStyle, StyleProp } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { color } from './theme';

function useReduceMotion() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/** Faint dot-matrix background (after React Bits' DotGrid). */
export const DotGrid = React.memo(function DotGrid() {
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <Pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <Circle cx="2" cy="2" r="1.1" fill={color.text} fillOpacity="0.07" />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#dots)" />
    </Svg>
  );
});

const GLYPHS = '01<>/\\[]{}#*+=';
/** Text that scrambles, then resolves left to right (after React Bits' DecryptedText). */
export function Decrypt({ text, style, dot }: { text: string; style: StyleProp<TextStyle>; dot?: boolean }) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (reduce) { setShown(text); return; }
    const chars = Array.from(text);
    let frame = 0;
    const frames = 16;
    const timer = setInterval(() => {
      frame++;
      const done = Math.floor(chars.length * frame / frames);
      setShown(chars.map((c, i) => (i < done || c === ' ' ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''));
      if (frame >= frames) clearInterval(timer);
    }, 32);
    return () => clearInterval(timer);
  }, [text, reduce]);
  return (
    <Text style={style} accessibilityLabel={text}>
      {shown}{dot ? <Text style={{ color: color.accent }}>.</Text> : null}
    </Text>
  );
}

/** Fade and rise on mount, with a GSAP-style expo.out curve. Give it a new key to replay. */
export function Enter({ children }: { children: ReactNode }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: reduce ? 0 : 520, easing: Easing.out(Easing.exp), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, reduce]);
  return (
    <Animated.View style={{ flex: 1, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}
